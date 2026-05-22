# Lightweight workspace image for user pods
# This image is used by replit users to run their own code
FROM node:22-alpine

WORKDIR /home/user

# Install essential tools
RUN apk add --no-cache bash curl git dumb-init

# Install common global tools users might need
RUN npm install -g nodemon typescript ts-node

# Create non-root user
RUN addgroup -g 1001 -S user && \
    adduser -S user -u 1001 && \
    chown -R user:user /home/user

USER user

# No server runs by default — container stays idle
# The orchestrator will exec into it and write files
# Users run their own dev servers (npm run dev, etc.)
ENTRYPOINT ["dumb-init", "--"]
CMD ["sleep", "infinity"]
