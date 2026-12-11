# Build on an always-on cloud host from tools/playertaza-bridge.
# Mount the configured Bubble conversation as a read-only secret at the path below.
FROM node:22-bookworm-slim AS sdk
WORKDIR /sdk
RUN node --input-type=module -e "import {writeFile} from 'node:fs/promises'; const r = await fetch('https://devstorage.jeejio.com/BubbleSDK/Bot/Bot_0.2.js'); if (!r.ok) throw Error('SDK download: ' + r.status); await writeFile('Bot_0.2.mjs', Buffer.from(await r.arrayBuffer()));"
RUN node --check Bot_0.2.mjs

FROM node:22-bookworm-slim
WORKDIR /app
COPY bridge.mjs core.mjs ./
COPY --from=sdk /sdk/Bot_0.2.mjs ./sdk/Bot_0.2.mjs
ENV PLAYERTAZA_BRIDGE_CONFIG=/run/secrets/pixelcup.json
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:4748/health').then(r=>r.json()).then(h=>process.exit(h.gifReady ? 0 : 1)).catch(()=>process.exit(1))"
CMD ["node", "bridge.mjs"]
