# Stage 1: Build React SPA
FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Empty API URLs so the browser calls same-origin /api/* proxied by Nginx
ARG REACT_APP_MATCH_API_URL=""
ARG REACT_APP_NEWS_API_URL=""
ARG REACT_APP_PREDICTION_API_URL=""
ARG REACT_APP_TEAM_API_URL=""
ARG REACT_APP_USER_API_URL=""

ENV REACT_APP_MATCH_API_URL=$REACT_APP_MATCH_API_URL \
    REACT_APP_NEWS_API_URL=$REACT_APP_NEWS_API_URL \
    REACT_APP_PREDICTION_API_URL=$REACT_APP_PREDICTION_API_URL \
    REACT_APP_TEAM_API_URL=$REACT_APP_TEAM_API_URL \
    REACT_APP_USER_API_URL=$REACT_APP_USER_API_URL \
    CI=false

RUN npm run build

# Stage 2: Serve static assets & reverse-proxy microservices
FROM nginx:1.27-alpine AS runner
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/build /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
