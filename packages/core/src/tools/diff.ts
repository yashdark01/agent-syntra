export interface PatchEdit {
  oldText: string;
  newText: string;
}

export type PatchResult =
  | { ok: true; content: string; appliedCount: number }
  | { ok: false; error: string };

/**
 * Applies exact search-and-replace edits sequentially, rejecting missing or
 * ambiguous matches so partial/corrupted writes never occur.
 */
export function applySearchReplacePatch(original: string, edits: PatchEdit[]): PatchResult {
  let updated = original;
  let appliedCount = 0;

  for (let i = 0; i < edits.length; i += 1) {
    const edit = edits[i]!;
    if (!edit.oldText) {
      return { ok: false, error: `Edit #${i + 1} has empty oldText.` };
    }

    const firstIdx = updated.indexOf(edit.oldText);
    if (firstIdx === -1) {
      return {
        ok: false,
        error: `Edit #${i + 1} target text was not found in file.`,
      };
    }

    const secondIdx = updated.indexOf(edit.oldText, firstIdx + edit.oldText.length);
    if (secondIdx !== -1) {
      return {
        ok: false,
        error: `Edit #${i + 1} matched multiple locations; include more surrounding context.`,
      };
    }

    updated =
      updated.slice(0, firstIdx) +
      edit.newText +
      updated.slice(firstIdx + edit.oldText.length);
    appliedCount += 1;
  }

  return { ok: true, content: updated, appliedCount };
}

/**
 * Produces a compact unified diff summary between `before` and `after`.
 */
export function createUnifiedDiff(filePath: string, before: string, after: string): string {
  if (before === after) {
    return '';
  }

  const oldLines = before.split('\n');
  const newLines = after.split('\n');

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const contextStart = Math.max(0, prefix - 3);
  const oldChangedEnd = oldLines.length - suffix;
  const newChangedEnd = newLines.length - suffix;
  const oldTailEnd = Math.min(oldLines.length, oldChangedEnd + 3);
  const newTailEnd = Math.min(newLines.length, newChangedEnd + 3);

  const header = [
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
    `@@ -${contextStart + 1},${oldTailEnd - contextStart} +${contextStart + 1},${newTailEnd - contextStart} @@`,
  ];

  const body: string[] = [];
  for (let i = contextStart; i < prefix; i += 1) {
    body.push(` ${oldLines[i]}`);
  }
  for (let i = prefix; i < oldChangedEnd; i += 1) {
    body.push(`-${oldLines[i]}`);
  }
  for (let i = prefix; i < newChangedEnd; i += 1) {
    body.push(`+${newLines[i]}`);
  }
  for (let i = oldChangedEnd; i < oldTailEnd; i += 1) {
    body.push(` ${oldLines[i]}`);
  }

  return [...header, ...body].join('\n');
}
