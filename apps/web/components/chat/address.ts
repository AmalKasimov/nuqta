/**
 * Подсказка — улица без дома, а человек набрал дом («Бунёдкор 5» → «Бунёдкор проспект»): дом не теряем.
 * exact = false — точка подсказки это середина улицы, её не берём, адрес с домом найдёт геокодер чата.
 */
export function withHouse(label: string, input: string): { text: string; exact: boolean } {
  const house = /(?:^|[\s,])(\d{1,4}(?:\s?[а-яёa-z])?(?:\/\d{1,3})?)\s*$/iu.exec(input.trim())?.[1];
  if (!house || /\d/.test(label.split(",").slice(1).join(","))) return { text: label, exact: true };
  return { text: `${label}, ${house.replace(/\s/g, "")}`, exact: false };
}
