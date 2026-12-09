# syntax=docker/dockerfile:1.7
# GAPV4: backend (Express) + หน้าเว็บ admin / doctor / farmer ใน image เดียว
# build ผ่าน deploy/docker-compose.yaml เท่านั้น (ต้องส่ง secret "appenv" = ไฟล์ env ของ stage นั้น)

# ---- 1. ติดตั้ง dependency ทั้งหมด (ใช้ build หน้าเว็บ) ----
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- 2. build หน้าเว็บทั้ง 3 ตัว ----
FROM deps AS web
# prod = เว็บอยู่ที่ / , uat = เว็บอยู่ที่ /uat
ARG STAGE=prod
COPY . .
# ค่า REACT_APP_* ถูกฝังลงหน้าเว็บตอน build จึงต้องมี .env ตอนนี้
# ส่งเข้ามาแบบ secret: ใช้ได้เฉพาะคำสั่งนี้ ไม่ค้างอยู่ใน image
# PUBLIC_URL ต้องเป็นตัวแปรจริง (config/paths.js อ่านก่อนโหลด .env)
RUN --mount=type=secret,id=appenv,target=/app/.env,required=true \
    if [ "$STAGE" = "uat" ]; then export PUBLIC_URL=/uat; fi; \
    GENERATE_SOURCEMAP=false npm run build

# ---- 3. image ที่ใช้รันจริง ----
FROM node:24-slim AS runtime
ENV NODE_ENV=production \
    REACT_APP_API_PORT=8080
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY server ./server
COPY scripts/migrate.js ./scripts/migrate.js
COPY SQL/migrations ./SQL/migrations
COPY app/src/assets ./app/src/assets
COPY index404.html ./
COPY --from=web /app/build ./build

# โฟลเดอร์ที่แอปเขียนไฟล์ (รูปแนบคำแนะนำของหมอ, log) ให้ user node เขียนได้
# compose mount volume ทับ report/ เพื่อไม่ให้รูปหายตอน deploy ใหม่
RUN mkdir -p app/src/assets/img/doctor/report logs \
    && touch logs/errorfile.json \
    && chown -R node:node app/src/assets/img/doctor/report logs
USER node

EXPOSE 8080
CMD ["node", "server/server.js", "deploy"]
