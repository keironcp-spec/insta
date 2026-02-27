FROM mcr.microsoft.com/playwright:v1.41.0-jammy

WORKDIR /app

# Copy backend
COPY package.json ./
RUN npm ci --production

# Install Playwright browsers
RUN npx playwright install chromium

# Copy source
COPY *.js ./

# Copy pre-built frontend
COPY ../front1/dist ./frontend-dist/

# Create directories
RUN mkdir -p uploads sessions

EXPOSE 3000

CMD ["node", "server.js"]