import { createHostedTranslateHandler } from "../../server/hostedAi.ts";

const handle = createHostedTranslateHandler();

// Vercel routes only the exported methods; every other method receives 405.
export const POST = (request: Request) => handle(request);
