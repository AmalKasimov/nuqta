import type { Format } from "@nuqta/contracts";
import type { FormatWeights } from "./types";

/** Таблица format_weights (docs/03 §4). Сумма = 1. coffee — из kb/product.md; остальные — предложение be-data.
 * s_competition — перцентиль числа конкурентов (больше = теснее), поэтому во всех форматах инвертируется (решение 20.12). */
export const FORMAT_WEIGHTS: Record<Format, FormatWeights> = {
  coffee: {
    weights: { resident: 0.15, daytime: 0.3, pyatak: 0.15, wealth: 0.25, momentum: 0.05, competition: 0.1 },
    invertCompetition: true,
  },
  lavash: {
    weights: { resident: 0.25, daytime: 0.2, pyatak: 0.15, wealth: 0.1, momentum: 0.1, competition: 0.2 },
    invertCompetition: true,
  },
  pharmacy: {
    weights: { resident: 0.35, daytime: 0.15, pyatak: 0.05, wealth: 0.15, momentum: 0.1, competition: 0.2 },
    invertCompetition: true,
  },
  minimarket: {
    weights: { resident: 0.35, daytime: 0.1, pyatak: 0.05, wealth: 0.15, momentum: 0.1, competition: 0.25 },
    invertCompetition: true,
  },
};
