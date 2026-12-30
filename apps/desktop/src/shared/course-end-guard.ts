function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

export function isCourseEndRequest(value: Record<string, unknown>): boolean {
  switch (value.kind) {
    case "course.end":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.today === "string" &&
        isIsoDate(value.today) &&
        (value.lesson === undefined ||
          (typeof value.lesson === "string" &&
            value.lesson.trim().length > 0 &&
            value.lesson.length <= 100 &&
            !/[\r\n]/.test(value.lesson)))
      );
    case "course.record":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.id === "string" &&
        /^\d{4}-\d{2}-\d{2}-\d{2}$/.test(value.id) &&
        isIsoDate(value.id.slice(0, 10))
      );
    case "course.finish":
      return (
        hasExactKeys(value, ["kind", "slug", "lesson", "today", "unanswered", "left", "partial"]) &&
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.lesson === "string" &&
        value.lesson.trim().length > 0 &&
        value.lesson.length <= 100 &&
        !/[\r\n]/.test(value.lesson) &&
        typeof value.today === "string" &&
        isIsoDate(value.today) &&
        typeof value.unanswered === "boolean" &&
        (value.left === undefined ||
          (typeof value.left === "string" &&
            value.left.trim().length > 0 &&
            value.left.length <= 2000 &&
            !/[\r\n]/.test(value.left))) &&
        (value.partial === undefined || value.partial === true)
      );
    case "course.unfinish":
    case "course.recordStatus":
      return (
        hasExactKeys(value, ["kind", "slug", "record"]) &&
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.record === "string" &&
        /^\d{4}-\d{2}-\d{2}-\d{2}$/.test(value.record) &&
        isIsoDate(value.record.slice(0, 10))
      );
    case "course.feedback":
      return (
        hasExactKeys(value, ["kind", "slug", "record", "amount", "level"]) &&
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.record === "string" &&
        /^\d{4}-\d{2}-\d{2}-\d{2}$/.test(value.record) &&
        isIsoDate(value.record.slice(0, 10)) &&
        (value.amount === "偏少" || value.amount === "刚好" || value.amount === "偏多") &&
        (value.level === "轻松" || value.level === "正好" || value.level === "吃力")
      );
    default:
      return false;
  }
}
