/** Reads an amount written by a person: Persian, Arabic-Indic or Latin digits, with
 * any thousands separators and a unit such as «تومان». Returns null when the text
 * holds no whole amount, so a missing budget is never counted as zero. */
export function parseAmount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== 'string') return null;
  const latin = value
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06F0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660));
  const digits = latin.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const amount = Number(digits);
  return Number.isSafeInteger(amount) ? amount : null;
}

/** The numeric budget of a project: the stored amount, else the amount read from
 * its display text (projects saved before amounts were stored separately). */
export function projectBudgetAmount(project: any): number | null {
  return typeof project?.budgetAmount === 'number' ? project.budgetAmount : parseAmount(project?.budget);
}
