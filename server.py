
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from pathlib import Path
import random
import string
import asyncio
import time

app = FastAPI(title="Reflex Reactor")

BASE_DIR = Path(__file__).resolve().parent

# ==========================================
# GAME SETTINGS
# ==========================================

ALLOWED_DURATIONS = [30, 60, 180, 300, 420]
ALLOWED_DIFFICULTIES = ["easy", "hard", "difficult"]

DEFAULT_DURATION = 30
DEFAULT_DIFFICULTY = "hard"

MAX_PLAYERS = 8
COUNTDOWN_SECONDS = 3

rooms = {}


# ==========================================
# WEBSITE FILES
# ==========================================

@app.get("/")
async def home():
    return FileResponse(BASE_DIR / "index.html")


@app.get("/style.css")
async def get_css():
    return FileResponse(BASE_DIR / "style.css")


@app.get("/script.js")
async def get_js():
    return FileResponse(BASE_DIR / "script.js")


# ==========================================
# PLAYER AND ROOM HELPERS
# ==========================================

def generate_player_id():
    return "".join(
        random.choices(string.ascii_letters + string.digits, k=12)
    )


def generate_room_code():
    characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

    while True:
        code = "".join(
            random.choices(characters, k=6)
        )

        if code not in rooms:
            return code


def create_player(name, websocket):
    return {
        "websocket": websocket,
        "name": str(name).strip()[:20] or "Player",
        "ready": False,
        "rematch_ready": False,
        "score": 0,
        "hits": 0,
        "wrongClicks": 0,
        "reactionTimes": [],
        "used_targets": set()
    }


def get_player_list(room):
    players = []

    for player_id, player in room["players"].items():
        players.append({
            "id": player_id,
            "name": player["name"],
            "ready": player["ready"],
            "rematch_ready": player["rematch_ready"],
            "score": player["score"],
            "hits": player["hits"],
            "wrongClicks": player["wrongClicks"]
        })

    return players


def reset_player(player):
    player["ready"] = False
    player["rematch_ready"] = False
    player["score"] = 0
    player["hits"] = 0
    player["wrongClicks"] = 0
    player["reactionTimes"] = []
    player["used_targets"] = set()


# ==========================================
# SEND AND BROADCAST
# ==========================================

async def send_to_player(player, message):
    try:
        await player["websocket"].send_json(message)
        return True
    except Exception:
        return False


async def broadcast(room_code, message):
    room = rooms.get(room_code)

    if not room:
        return

    disconnected = []

    for player_id, player in list(room["players"].items()):
        success = await send_to_player(player, message)

        if not success:
            disconnected.append(player_id)

    for player_id in disconnected:
        room["players"].pop(player_id, None)

    if not room["players"]:
        rooms.pop(room_code, None)


async def send_room_update(room_code):
    room = rooms.get(room_code)

    if not room:
        return

    await broadcast(room_code, {
        "type": "room_update",
        "room_code": room_code,
        "players": get_player_list(room),
        "status": room["status"],
        "duration": room["duration"],
        "difficulty": room["difficulty"]
    })


# ==========================================
# SCOREBOARD UPDATE
# ==========================================

async def send_score_update(room_code):
    room = rooms.get(room_code)

    if not room:
        return

    await broadcast(room_code, {
        "type": "score_update",
        "players": get_player_list(room)
    })


# ==========================================
# FINAL RESULTS
# ==========================================

async def send_final_results(room_code):
    room = rooms.get(room_code)

    if not room or room["status"] != "playing":
        return

    room["status"] = "finished"

    results = []

    for player_id, player in room["players"].items():
        times = player["reactionTimes"]

        results.append({
            "id": player_id,
            "name": player["name"],
            "score": player["score"],
            "hits": player["hits"],
            "wrongClicks": player["wrongClicks"],
            "averageReaction": (
                round(sum(times) / len(times))
                if times else 0
            ),
            "fastestReaction": min(times) if times else 0
        })

    results.sort(
        key=lambda player: player["score"],
        reverse=True
    )

    await broadcast(room_code, {
        "type": "results",
        "results": results,
        "duration": room["duration"]
    })


# ==========================================
# START GAME
# ==========================================

async def start_room_game(room_code):
    room = rooms.get(room_code)

    if not room or room["status"] != "waiting":
        return

    if len(room["players"]) < 2:
        return

    if not all(
        player["ready"]
        for player in room["players"].values()
    ):
        return

    room["status"] = "countdown"
    room["round_id"] += 1

    round_id = room["round_id"]

    for player in room["players"].values():
        reset_player(player)

    start_at = time.time() + COUNTDOWN_SECONDS

    room["start_at"] = start_at

    await broadcast(room_code, {
        "type": "countdown",
        "seconds": COUNTDOWN_SECONDS,
        "start_at": start_at,
        "round_id": round_id,
        "duration": room["duration"]
    })


# ==========================================
# CREATE ROOM
# ==========================================

def create_room_data(difficulty, duration):
    return {
        "players": {},
        "status": "waiting",
        "difficulty": difficulty,
        "duration": duration,
        "round_id": 0,
        "start_at": None,
        "round_start": None
    }


# ==========================================
# WEBSOCKET MULTIPLAYER
# ==========================================

@app.websocket("/ws/{room_code}")
async def websocket_endpoint(websocket: WebSocket, room_code: str):

    await websocket.accept()

    room_code = room_code.upper()
    player_id = generate_player_id()

    try:

        while True:

            data = await websocket.receive_json()
            action = data.get("action")

            # ==================================
            # CREATE ROOM
            # ==================================

            if action == "create":

                if player_id in rooms.get(room_code, {}).get("players", {}):
                    continue

                if room_code in rooms:
                    await websocket.send_json({
                        "type": "error",
                        "message": "Room already exists. Please try again."
                    })
                    continue

                difficulty = data.get(
                    "difficulty",
                    DEFAULT_DIFFICULTY
                )

                if difficulty not in ALLOWED_DIFFICULTIES:
                    difficulty = DEFAULT_DIFFICULTY

                duration = data.get(
                    "duration",
                    DEFAULT_DURATION
                )

                if duration not in ALLOWED_DURATIONS:
                    duration = DEFAULT_DURATION

                rooms[room_code] = create_room_data(
                    difficulty,
                    duration
                )

                room = rooms[room_code]

                room["players"][player_id] = create_player(
                    data.get("name", "Player"),
                    websocket
                )

                await websocket.send_json({
                    "type": "created",
                    "room_code": room_code,
                    "player_id": player_id,
                    "duration": room["duration"],
                    "difficulty": room["difficulty"]
                })

                await send_room_update(room_code)

            # ==================================
            # JOIN ROOM
            # ==================================

            elif action == "join":

                room = rooms.get(room_code)

                if not room:
                    await websocket.send_json({
                        "type": "error",
                        "message": "Room not found."
                    })
                    continue

                if room["status"] != "waiting":
                    await websocket.send_json({
                        "type": "error",
                        "message": "This game has already started."
                    })
                    continue

                if len(room["players"]) >= MAX_PLAYERS:
                    await websocket.send_json({
                        "type": "error",
                        "message": "Room is full."
                    })
                    continue

                room["players"][player_id] = create_player(
                    data.get("name", "Player"),
                    websocket
                )

                await websocket.send_json({
                    "type": "joined",
                    "room_code": room_code,
                    "player_id": player_id,
                    "duration": room["duration"],
                    "difficulty": room["difficulty"]
                })

                await send_room_update(room_code)

            # ==================================
            # READY SYSTEM
            # ==================================

            elif action == "ready":

                room = rooms.get(room_code)

                if not room or player_id not in room["players"]:
                    continue

                if room["status"] != "waiting":
                    continue

                player = room["players"][player_id]

                player["ready"] = bool(
                    data.get("ready", False)
                )

                await send_room_update(room_code)

                players = list(room["players"].values())

                if (
                    len(players) >= 2
                    and all(p["ready"] for p in players)
                ):
                    await start_room_game(room_code)

            # ==================================
            # NORMAL TARGET HIT
            # ==================================

            elif action == "hit":

                room = rooms.get(room_code)

                if not room or room["status"] != "playing":
                    continue

                player = room["players"].get(player_id)

                if not player:
                    continue

                if data.get("round_id") != room["round_id"]:
                    continue

                target_id = data.get("target_id")
                reaction = data.get("reaction")

                if type(target_id) is not int:
                    continue

                if not isinstance(reaction, (int, float)):
                    continue

                if not 0 <= reaction <= 5000:
                    continue

                if target_id in player["used_targets"]:
                    continue

                player["used_targets"].add(target_id)

                player["score"] += 10

                if reaction < 250:
                    player["score"] += 5

                player["hits"] += 1
                player["reactionTimes"].append(round(reaction))

                await send_score_update(room_code)

            # ==================================
            # BOMB TARGET HIT
            # ==================================

            elif action == "bomb":

                room = rooms.get(room_code)

                if not room or room["status"] != "playing":
                    continue

                player = room["players"].get(player_id)

                if not player:
                    continue

                if data.get("round_id") != room["round_id"]:
                    continue

                target_id = data.get("target_id")

                if type(target_id) is not int:
                    continue

                if target_id in player["used_targets"]:
                    continue

                player["used_targets"].add(target_id)

                player["score"] = max(
                    0,
                    player["score"] - 10
                )

                await send_score_update(room_code)

            # ==================================
            # WRONG CLICK
            # ==================================

            elif action == "wrong_click":

                room = rooms.get(room_code)

                if not room or room["status"] != "playing":
                    continue

                player = room["players"].get(player_id)

                if not player:
                    continue

                if data.get("round_id") != room["round_id"]:
                    continue

                player["wrongClicks"] += 1

                player["score"] = max(
                    0,
                    player["score"] - 5
                )

                await send_score_update(room_code)

            # ==================================
            # REMATCH
            # ==================================

            elif action == "rematch":

                room = rooms.get(room_code)

                if not room or room["status"] != "finished":
                    continue

                player = room["players"].get(player_id)

                if not player:
                    continue

                player["rematch_ready"] = True

                players = list(room["players"].values())

                ready_count = sum(
                    1 for p in players if p["rematch_ready"]
                )

                await broadcast(room_code, {
                    "type": "rematch_update",
                    "ready": ready_count,
                    "total": len(players)
                })

                if (
                    len(players) >= 2
                    and all(p["rematch_ready"] for p in players)
                ):

                    for p in players:
                        reset_player(p)

                    room["status"] = "waiting"

                    await send_room_update(room_code)

            # ==================================
            # LEAVE ROOM
            # ==================================

            elif action == "leave":
                break

    except WebSocketDisconnect:
        pass

    except Exception as error:
        print("WebSocket error:", error)

    finally:

        room = rooms.get(room_code)

        if room and player_id in room["players"]:

            room["players"].pop(player_id, None)

            if not room["players"]:
                rooms.pop(room_code, None)

            else:

                if room["status"] == "countdown":
                    if len(room["players"]) < 2:
                        room["status"] = "waiting"

                await send_room_update(room_code)


# ==========================================
# AUTOMATIC MULTIPLAYER TIMER
# ==========================================

async def game_scheduler():

    while True:

        await asyncio.sleep(0.1)

        for room_code, room in list(rooms.items()):

            # START AFTER COUNTDOWN

            if room["status"] == "countdown":

                if time.time() >= room["start_at"]:

                    if len(room["players"]) < 2:
                        room["status"] = "waiting"
                        await send_room_update(room_code)
                        continue

                    room["status"] = "playing"
                    room["round_start"] = time.time()

                    await broadcast(room_code, {
                        "type": "game_start",
                        "duration": room["duration"],
                        "round_id": room["round_id"]
                    })

            # END GAME WHEN TIME EXPIRES

            elif room["status"] == "playing":

                elapsed = (
                    time.time() - room["round_start"]
                )

                if elapsed >= room["duration"]:
                    await send_final_results(room_code)


# ==========================================
# SERVER STARTUP
# ==========================================

@app.on_event("startup")
async def startup_event():
    asyncio.create_task(game_scheduler())
