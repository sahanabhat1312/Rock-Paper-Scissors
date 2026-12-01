import random

from flask import Flask, jsonify, render_template, request, session

app = Flask(__name__)
app.secret_key = "change-this-secret-key-before-deploying"

CHOICES = ["rock", "paper", "scissors"]
BEATS = {"rock": "scissors", "scissors": "paper", "paper": "rock"}
MATCH_ROUNDS = 5
MAX_HISTORY = 50


def new_state(mode="free"):
    return {"player": 0, "computer": 0, "draws": 0, "rounds": 0,
            "history": [], "mode": mode, "match_over": False}


def get_state():
    if "game" not in session:
        session["game"] = new_state()
    return session["game"]


def public(state):
    data = dict(state)
    data["match_rounds"] = MATCH_ROUNDS
    if state["match_over"]:
        if state["player"] > state["computer"]:
            data["match_winner"] = "player"
        elif state["computer"] > state["player"]:
            data["match_winner"] = "computer"
        else:
            data["match_winner"] = "draw"
    return data


@app.route("/")
def index():
    return render_template("index.html")


@app.get("/api/state")
def api_state():
    return jsonify(public(get_state()))


@app.post("/api/play")
def api_play():
    state = get_state()
    body = request.get_json(silent=True) or {}
    player = body.get("choice")

    if player not in CHOICES:
        return jsonify(error="Choose rock, paper or scissors."), 400
    if state["match_over"]:
        return jsonify(error="Match finished. Press Play again."), 400

    computer = random.choice(CHOICES)
    if player == computer:
        result = "draw"
        state["draws"] += 1
    elif BEATS[player] == computer:
        result = "win"
        state["player"] += 1
    else:
        result = "lose"
        state["computer"] += 1

    state["rounds"] += 1
    state["history"].append({"round": state["rounds"], "player": player,
                             "computer": computer, "result": result})
    state["history"] = state["history"][-MAX_HISTORY:]
    if state["mode"] == "best5" and state["rounds"] >= MATCH_ROUNDS:
        state["match_over"] = True

    session["game"] = state
    session.modified = True
    out = public(state)
    out.update(player_choice=player, computer_choice=computer, result=result)
    return jsonify(out)


@app.post("/api/reset")
def api_reset():
    body = request.get_json(silent=True) or {}
    mode = body.get("mode", get_state()["mode"])
    if mode not in ("free", "best5"):
        mode = "free"
    session["game"] = new_state(mode)
    session.modified = True
    return jsonify(public(session["game"]))


if __name__ == "__main__":
    app.run(debug=True)