from flask import Flask, render_template, request, jsonify
import random
from collections import deque

app = Flask(__name__)
TOTAL_LEVELS = 50

# Keep the requested progression: 3x3, then 4x4, then 5x5.
def board_size(level):
    if level <= 20:
        return 3
    if level <= 40:
        return 4
    return 5

def get_mode(level):
    """Rotate puzzle types so the objective changes throughout the 50 levels."""
    modes = [
        "standard", "reverse", "alphabet", "reverse_alphabet",
        "multiples", "expressions", "shapes"
    ]
    return modes[(level - 1) % len(modes)]

def make_labels(size, mode, level):
    count = size * size - 1

    if mode == "standard":
        labels = [str(n) for n in range(1, count + 1)]
        objective = f"Arrange the numbers in ascending order: 1 to {count}."
        title = "Standard Numbers"

    elif mode == "reverse":
        labels = [str(n) for n in range(count, 0, -1)]
        objective = f"Arrange the numbers in descending order: {count} to 1."
        title = "Reverse Numbers"

    elif mode == "alphabet":
        labels = [chr(65 + (i % 26)) for i in range(count)]
        objective = f"Arrange the letters from A onwards, ending at {labels[-1]}."
        title = "Alphabet Order"

    elif mode == "reverse_alphabet":
        letters = [chr(65 + (i % 26)) for i in range(count)]
        labels = list(reversed(letters))
        objective = f"Arrange the letters in reverse order: {labels[0]} to {labels[-1]}."
        title = "Reverse Alphabet"

    elif mode == "multiples":
        multiplier = [2, 3, 5, 4, 6][(level // 7) % 5]
        labels = [str(multiplier * (i + 1)) for i in range(count)]
        objective = f"Arrange the multiples of {multiplier} from smallest to largest."
        title = f"{multiplier} Times Table"

    elif mode == "expressions":
        # Expressions are sorted by their evaluated answers before becoming the goal.
        candidates = [
            ("1+1", 2), ("6-3", 3), ("2×2", 4), ("10-5", 5),
            ("12÷2", 6), ("3+4", 7), ("4×2", 8), ("15-6", 9),
            ("5×2", 10), ("24÷2", 12), ("7+6", 13), ("4×4", 16),
            ("20-3", 17), ("6×3", 18), ("40÷2", 20), ("5×5", 25),
            ("30-4", 26), ("7×4", 28), ("64÷2", 32), ("9×4", 36),
            ("50-10", 40), ("8×6", 48), ("100÷2", 50), ("12×5", 60)
        ]
        labels = [expression for expression, answer in candidates[:count]]
        objective = "Solve each expression mentally, then arrange tiles from the lowest answer to the highest."
        title = "Solve & Sort"

    else:  # shapes
        shapes = [
            ("●", "Circle"), ("■", "Square"), ("▲", "Triangle"),
            ("◆", "Diamond"), ("★", "Star"), ("⬟", "Pentagon"),
            ("⬢", "Hexagon"), ("♥", "Heart"), ("✚", "Plus"),
            ("☾", "Crescent"), ("✿", "Flower"), ("✦", "Sparkle"),
            ("⬤", "Filled circle"), ("▣", "Box"), ("▼", "Down triangle"),
            ("◇", "Outline diamond"), ("✧", "Outline star"), ("⬡", "Hexagon outline"),
            ("♣", "Club"), ("♠", "Spade"), ("☀", "Sun"), ("☂", "Umbrella"),
            ("♫", "Music note"), ("☘", "Clover")
        ]
        labels = [symbol for symbol, name in shapes[:count]]
        names = [name for symbol, name in shapes[:count]]
        objective = "Arrange the shapes in the displayed target order. Read the shape key below the board."
        title = "Shape Sequence"
        return labels, objective, title, names

    return labels, objective, title, []

def neighbors(index, size):
    row, col = divmod(index, size)
    result = []
    for dr, dc in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
        nr, nc = row + dr, col + dc
        if 0 <= nr < size and 0 <= nc < size:
            result.append(nr * size + nc)
    return result

def connected_cells(size, locked):
    """Check that all non-locked board cells remain connected."""
    allowed = set(range(size * size)) - set(locked)
    start = next(iter(allowed))
    seen = {start}
    queue = deque([start])
    while queue:
        current = queue.popleft()
        for nxt in neighbors(current, size):
            if nxt in allowed and nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return seen == allowed

def choose_locked_cells(size, level):
    """Choose 1 or 2 target-correct cells, never the blank, without splitting the board."""
    if level % 4 not in (0, 1):
        return []

    wanted = 2 if level % 8 == 0 else 1
    candidates = list(range(size * size - 1))  # final cell is the blank
    random.shuffle(candidates)

    for start in range(len(candidates)):
        locked = []
        for candidate in candidates[start:]:
            trial = locked + [candidate]
            if connected_cells(size, trial):
                locked = trial
            if len(locked) == wanted:
                return locked
    return []

def make_puzzle(level):
    size = board_size(level)
    mode = get_mode(level)
    labels, objective, mode_title, shape_names = make_labels(size, mode, level)
    locked = choose_locked_cells(size, level)

    # A solved board is [1, 2, ..., N-1, 0]. Legal moves from it guarantee solvability.
    solved = list(range(1, size * size)) + [0]
    board = solved[:]
    empty = len(board) - 1
    previous_empty = -1

    difficulty = (level - 1) % 20
    scramble_steps = 24 + difficulty * 2 + size * 5
    for _ in range(scramble_steps):
        choices = [
            pos for pos in neighbors(empty, size)
            if pos != previous_empty and pos not in locked
        ]
        if not choices:
            choices = [pos for pos in neighbors(empty, size) if pos not in locked]
        if not choices:
            break
        chosen = random.choice(choices)
        board[empty], board[chosen] = board[chosen], board[empty]
        previous_empty, empty = empty, chosen

    # Avoid accidentally serving an already-solved board.
    if board == solved:
        choices = [pos for pos in neighbors(empty, size) if pos not in locked]
        if choices:
            chosen = choices[0]
            board[empty], board[chosen] = board[chosen], board[empty]

    max_moves = size * size * 5 + (level // 10) * 2
    time_limit = (size * 55) + 90 + (level // 10) * 8

    return {
        "level": level,
        "size": size,
        "mode": mode,
        "mode_title": mode_title,
        "objective": objective,
        "labels": labels,
        "shape_names": shape_names,
        "board": board,
        "locked": locked,
        "time_limit": time_limit,
        "move_limit": max_moves
    }

@app.route("/")
def home():
    return render_template("index.html")

@app.route("/api/new")
def new_game():
    try:
        level = max(1, min(TOTAL_LEVELS, int(request.args.get("level", 1))))
    except (TypeError, ValueError):
        level = 1
    return jsonify(make_puzzle(level))

@app.route("/api/move", methods=["POST"])
def move():
    data = request.get_json(force=True)
    board = data.get("board", [])
    size = int(data.get("size", 3))
    locked = data.get("locked", [])
    try:
        tile_index = int(data.get("index"))
        locked = [int(x) for x in locked]
    except (TypeError, ValueError):
        return jsonify({"ok": False, "message": "Invalid move data."}), 400

    if size not in (3, 4, 5) or len(board) != size * size:
        return jsonify({"ok": False, "message": "Invalid board."}), 400
    if not all(isinstance(x, int) for x in board) or sorted(board) != list(range(size * size)):
        return jsonify({"ok": False, "message": "Board data is invalid."}), 400
    if tile_index < 0 or tile_index >= len(board) or tile_index in locked:
        return jsonify({"ok": False, "message": "That tile is locked or invalid."}), 400

    empty = board.index(0)
    if tile_index not in neighbors(empty, size):
        return jsonify({"ok": False, "message": "Choose a tile beside the empty space."}), 400

    board[empty], board[tile_index] = board[tile_index], board[empty]
    won = board == (list(range(1, size * size)) + [0])
    return jsonify({"ok": True, "board": board, "won": won})

@app.route("/api/hint", methods=["POST"])
def hint():
    data = request.get_json(force=True)
    board = data.get("board", [])
    size = int(data.get("size", 3))
    locked = data.get("locked", [])
    if size not in (3, 4, 5) or len(board) != size * size:
        return jsonify({"ok": False}), 400
    empty = board.index(0)
    candidates = [i for i in neighbors(empty, size) if i not in locked]
    if not candidates:
        return jsonify({"ok": False}), 400
    # A simple hint points to an adjacent movable tile that is not already correct.
    target = next((i for i in candidates if board[i] != i + 1), candidates[0])
    return jsonify({"ok": True, "index": target, "label": data.get("labels", [])[board[target]-1]})

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
