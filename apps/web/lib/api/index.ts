// Клиент API для фронта: единственная точка, откуда экраны берут данные (CLAUDE.md «Цифры только из API»).
export { createApi, NuqtaApiError, type ApiOptions, type NuqtaApi } from "./client";
export { parseFrame, readChatEvents, type ChatEvent } from "./sse";
