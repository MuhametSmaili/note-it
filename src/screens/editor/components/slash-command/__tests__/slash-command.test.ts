import { nextSelection } from "../slash-command";

const moves = Array.from({ length: 12 }, (_, index) => index + 1).flatMap((count) =>
  Array.from({ length: count }, (_, selected) =>
    [-1, 1].flatMap((step) => [true, false].map((held) => ({ selected, step, count, held }))),
  ).flat(),
);
const staysInside = ({ selected, step, count }: (typeof moves)[number]) =>
  selected + step >= 0 && selected + step < count;

it("always lands on a command in the list", () => {
  for (const move of moves) {
    expect(nextSelection(move)).toBeGreaterThanOrEqual(0);
    expect(nextSelection(move)).toBeLessThan(move.count);
  }
});

it("moves one step when that stays in the list", () => {
  for (const move of moves.filter(staysInside)) {
    expect(nextSelection(move)).toBe(move.selected + move.step);
  }
});

it("stops at either end while the key is held", () => {
  for (const move of moves.filter((candidate) => candidate.held && !staysInside(candidate))) {
    expect(nextSelection(move)).toBe(move.selected);
  }
});

it("wraps to the other end on a fresh press", () => {
  for (const move of moves.filter((candidate) => !candidate.held && !staysInside(candidate))) {
    expect(nextSelection(move)).toBe(move.step > 0 ? 0 : move.count - 1);
  }
});
