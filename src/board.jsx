import React from "react";
import { GripVertical } from "lucide-react";

const MIN = 190;
function resized(widths, index, delta) {
  const result = widths.slice(),
    right = delta > 0;
  let amount = 0;
  for (
    let j = right ? index + 1 : index;
    j >= 0 && j < result.length;
    j += right ? 1 : -1
  ) {
    const take = Math.min(
      Math.abs(delta) - amount,
      Math.max(0, result[j] - MIN),
    );
    result[j] -= take;
    amount += take;
    if (amount >= Math.abs(delta)) break;
  }
  result[right ? index : index + 1] += amount;
  return result;
}
function Divider({ index, board, name, apply }) {
  const start = React.useRef(null);
  const measure = () =>
    Array.from(
      board.current.querySelectorAll(":scope > article"),
      (el) => el.getBoundingClientRect().width,
    );
  const update = (e) => {
    if (!start.current) return;
    const { widths, x } = start.current;
    const next = resized(widths, index, e.clientX - x);
    board.current.style.setProperty("--tracks", tracks(next));
    return next;
  };
  const cancel = () => {
    start.current = null;
    board.current.style.removeProperty("--tracks");
  };
  return (
    <div
      className="divider"
      tabIndex={0}
      role="separator"
      aria-label={"Resize " + name + " column"}
      aria-orientation="vertical"
      title="Drag to resize · Arrow keys adjust · Double-click to reset"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        start.current = { widths: measure(), x: e.clientX };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={update}
      onPointerUp={(e) => {
        const next = update(e);
        const changed =
          start.current && Math.abs(start.current.x - e.clientX) > 1;
        cancel();
        if (changed) apply(next);
      }}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
      onDoubleClick={() => apply(null)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -24, ArrowRight: 24 }[e.key];
        if (step) {
          e.preventDefault();
          apply(resized(measure(), index, step));
        }
        if (e.key === "Home") apply(null);
      }}
    >
      <span />
    </div>
  );
}
const tracks = (widths) =>
  widths.map((n) => "minmax(" + MIN + "px," + n + "fr)").join(" ");
export function Board({
  accounts,
  names,
  widths,
  onWidths,
  onMove,
  Account,
  active,
}) {
  const board = React.useRef(null),
    moving = React.useRef(null);
  const known = accounts.map((i) => widths[i]).filter(Boolean);
  const mean = known.length ? known.reduce((a, b) => a + b) / known.length : 1;
  const sizes = accounts.map((i) => widths[i] || mean);
  const apply = (next) =>
    onWidths(
      next
        ? {
            ...widths,
            ...Object.fromEntries(accounts.map((id, i) => [id, next[i]])),
          }
        : {},
    );
  return (
    <div className="boardFrame">
      <div
        ref={board}
        className="board"
        style={{
          "--base": tracks(sizes),
          "--minimum":
            MIN * accounts.length + 16 * (accounts.length - 1) + "px",
        }}
      >
        {accounts.map((id, i) => {
          const start = (e) => {
            moving.current = id;
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", "column");
            e.dataTransfer.setDragImage(
              e.currentTarget.closest(".account"),
              24,
              24,
            );
          };
          const end = () => {
            moving.current = null;
            board.current
              ?.querySelectorAll(".over")
              .forEach((el) => el.classList.remove("over"));
          };
          const grip = (
            <button
              type="button"
              className="columnGrip"
              aria-label={"Move " + names[id] + " column"}
              title="Drag account or use left and right arrows"
              onKeyDown={(e) => {
                const direction = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                if (direction) {
                  e.preventDefault();
                  if (accounts[i + direction] != null)
                    onMove(id, accounts[i + direction]);
                }
              }}
            >
              <GripVertical size={17} />
            </button>
          );
          return (
            <Account
              key={id}
              j={id}
              name={names[id]}
              active={active}
              grip={grip}
              dragProps={{
                draggable: true,
                onDragStart: start,
                onDragEnd: end,
              }}
              dropColumn={() => {
                const from = moving.current;
                if (from === null) return false;
                end();
                if (from !== id) onMove(from, id);
                return true;
              }}
              divider={
                i < accounts.length - 1 ? (
                  <Divider
                    name={names[id]}
                    index={i}
                    board={board}
                    apply={apply}
                  />
                ) : null
              }
            />
          );
        })}
      </div>
    </div>
  );
}
