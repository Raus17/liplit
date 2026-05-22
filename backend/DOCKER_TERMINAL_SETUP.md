# Docker Terminal Setup

Connect the terminal to a **running Docker container** so you can run `npm run dev` inside the container and expose ports to your frontend.

## Quick Setup

### 1. Start your Docker container

```bash
# Build the image
docker build -t backend .

# Run the container (expose port 5000)
docker run -it --name backend -p 5000:5000 backend npm run dev
```

Or from Docker Compose:
```bash
docker-compose up
```

### 2. Enable Docker mode in Node.js backend

Edit your `.env` file or create `.env.terminal`:

```env
USE_DOCKER=true
DOCKER_CONTAINER=backend
```

Or set environment variables before running:
```bash
# Windows PowerShell
$env:USE_DOCKER = "true"
$env:DOCKER_CONTAINER = "backend"
npm run dev

# Linux/Mac
export USE_DOCKER=true
export DOCKER_CONTAINER=backend
npm run dev
```

### 3. Start your backend server locally

```bash
npm run dev
```

### 4. Open the terminal client

Open in browser:
```
http://localhost:5000/terminal-client.html
```

Click **"Connect"** and you'll connect to your Docker container!

### 5. Now you can run commands in the container

```bash
npm run dev        # Start the backend inside container
npm list           # List packages
npm install        # Install dependencies
npm run build      # Build the project
```

## Finding Container Name/ID

```bash
# List running containers
docker ps

# Copy the CONTAINER ID or NAME and use it in .env
```

Example output:
```
CONTAINER ID   IMAGE     NAMES
a1b2c3d4e5f6   backend   backend
```

Use `backend` (the NAMES column) as your `DOCKER_CONTAINER` value.

## Port Mapping

When you run in Docker, make sure ports are exposed:

```bash
# Expose port 5000 and 3000 (for frontend)
docker run -it \
  --name backend \
  -p 5000:5000 \
  -p 3000:3000 \
  backend npm run dev
```

Now your frontend can access the backend via `http://localhost:5000`

## Common Issues

### "Cannot connect to Docker container"

1. **Container not running:**
   ```bash
   docker ps  # See if container is running
   docker logs backend  # Check container logs
   ```

2. **Wrong container name:**
   ```bash
   docker ps  # Get correct name/ID
   # Update DOCKER_CONTAINER in .env
   ```

3. **Docker daemon not running:**
   ```bash
   # Windows: Start Docker Desktop
   # Linux: sudo systemctl start docker
   ```

### "Cannot run the command inside container"

Make sure `sh` or `bash` is available in your container:
```dockerfile
# In your Dockerfile
RUN apk add --no-cache bash  # For Alpine
# or
RUN apt-get install -y bash  # For Debian/Ubuntu
```

## Docker + Frontend Connection

Once running in Docker:

**Frontend → Backend connection:**
```javascript
// In your frontend code
const API_URL = 'http://localhost:5000';

// This works because:
// Docker container port 5000 is mapped to localhost:5000
// Both frontend and container can communicate on localhost
```

## Switching Between Local and Docker

**Local Shell (Default):**
```bash
USE_DOCKER=false
npm run dev
```

**Docker Container:**
```bash
USE_DOCKER=true
DOCKER_CONTAINER=backend
npm run dev
```

## Example Workflow

```bash
# 1. Build and run container
docker run -it --name backend -p 5000:5000 backend

# 2. In another terminal, start your Node.js server with Docker mode
USE_DOCKER=true npm run dev

# 3. Open browser to http://localhost:5000/terminal-client.html

# 4. Click Connect - you're now in the Docker container!

# 5. Run commands:
$ npm run dev    # Starts the app inside container
$ npm list
$ cat package.json
# Terminal output streams back to browser in real-time
```

## Advanced: Connect to Multiple Containers

Run multiple backends in different containers:

```bash
# Terminal 1: Container 1
docker run -it --name backend1 -p 5001:5000 backend

# Terminal 2: Container 2  
docker run -it --name backend2 -p 5002:5000 backend

# Terminal 3: Node.js server with Docker mode for backend1
DOCKER_CONTAINER=backend1 npm run dev
```

Then connect to `http://localhost:5000/terminal-client.html` to access backend1.

## References

- [Docker Exec Documentation](https://docs.docker.com/engine/reference/commandline/exec/)
- [node-pty with Docker](https://github.com/microsoft/node-pty)
