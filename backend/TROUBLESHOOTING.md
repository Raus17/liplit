# Pod Startup Issues - Troubleshooting Guide

## What Was Wrong ❌

1. **Readiness probes were commented out**
   - Kubernetes had no way to detect when pod was healthy
   - Terminal waited for pod to be "Ready" but it never reported ready
   - This caused the 30-second timeout

2. **30-second timeout was too short**
   - Pod startup takes 30-60+ seconds on first run
   - Image pull, container start, health checks all take time

3. **Poor error visibility**
   - Hard to see what phase the pod was stuck in
   - No logs about why it was failing

4. **Missing health endpoint checks**
   - Pod container might not be serving on port 5000
   - /health endpoint might not exist or be slow

## Fixes Applied ✓

### 1. **Added Readiness & Liveness Probes**
```javascript
readinessProbe: {
  httpGet: { path: "/health", port: 5000 },
  initialDelaySeconds: 5,    // Wait 5s before first check
  periodSeconds: 3,           // Check every 3s
  timeoutSeconds: 2,         // 2s to respond
  failureThreshold: 2,       // Fail after 2 timeouts
}

livenessProbe: {
  initialDelaySeconds: 10,   // App needs 10s to start
  periodSeconds: 5,
  failureThreshold: 3,
}
```

### 2. **Increased Timeout to 60 Seconds**
- Changed from 30s → 60s in `waitForPodReady()`
- Pod now has time to pull image, start, and become ready

### 3. **Added Detailed Logging**
- Shows pod phase transitions (Pending → Running)
- Shows ready conditions (Ready condition status)
- Shows container status and errors

### 4. **Better Error Messages**
- Detects CrashLoopBackOff (app crashing)
- Shows why pod failed
- Distinguishes between transient and fatal errors

## How to Debug Now 🔍

###**Option 1: Check Pod Status in Real-time**
```bash
node check-k8s.js
```

Shows:
```
USER PODS:

📦 user-pod-test
   Phase: ✓ Running
   Ready: ✓ True
   Containers: ✓ True  
   Containers:
      ✓ workspace: Running
   Age: 45s
```

### **Option 2: Watch Pod Events**
```bash
kubectl get events -n default --sort-by='.lastTimestamp'
```

### **Option 3: View Pod Logs**
```bash
kubectl logs user-pod-test  -n default
```

### **Option 4: Describe Pod**
```bash
kubectl describe pod user-pod-test -n default
```

Shows full pod events and conditions.

## Common Issues & Solutions 🔧

### **Pod stuck in "Pending"**
```
⏳ Phase: Pending
```
**Cause:** Image not pulled yet, node has no capacity, or scheduler issue
**Solution:** Wait longer (5-30 seconds) or check node status:
```bash
kubectl get nodes
kubectl describe pod user-pod-test
```

### **Pod in "CrashLoopBackOff"**
```
✗ Phase: CrashLoopBackOff
```
**Cause:** Application crashes on startup
**Solution:** Check pod logs:
```bash
kubectl logs user-pod-test
```
Look for:
- Missing environment variables
- Health endpoint returns 500
- Port 5000 not accessible

### **Pod Running but "Ready: False"**
```
✓ Phase: Running
✗ Ready: False
```
**Cause:** Health check failing
**Solution:** 
- Is `/health` endpoint working?
- Is port 5000 open?
- Increase `initialDelaySeconds` if app slow to start:
  ```javascript
  readinessProbe: {
    initialDelaySeconds: 15,  // Give app more time  
    ...
  }
  ```

### **Terminal won't connect (timeout after 60s)**
**Cause:** Pod never becomes ready
**Solutions:**
1. Check if Docker image exists:
   ```bash
   docker images | grep backend
   ```

2. Verify custom Docker image is specified:
   ```bash
   echo $DOCKER_IMAGE
   ```

3. Check if image needs to be built:
   ```bash
   docker build -t backend:latest .
   ```

4. Increase timeout in terminal.handler.js:
   ```javascript
   await waitForPodReady(k8sApi, podName, 90000);  // 90 seconds
   ```

## Performance Optimization 🚀

### **Seed Images on Nodes**
Pre-pull Docker image so K8s doesn't pull it:
```bash
# On each K8s node:
docker pull replit-backend:latest
```

### **Use Smaller Base Image**
In your Dockerfile:
```dockerfile
# ❌ Slow (1.5 GB)
FROM ubuntu:22.04

# ✓ Fast (150 MB) 
FROM node:20-alpine
```

### **Skip Unnecessary Probes**
Remove if app doesn't need them:
```javascript
// Already has default probes, remove comments to disable
// livenessProbe: null,   
// readinessProbe: null,
```

## Expected Timeline 📊

**First Pod Startup (image not cached):**
```
0s    - Pod creation requested
1-3s  - Scheduled on node
3-60s - Image pull (30-50 seconds typically)
60-65s - Container startup
65-75s - Readiness checks pass
75s+ - Terminal connects
```

**Subsequent Pod Startups (image cached):**
```
0s    - Pod creation requested  
1-3s  - Scheduled on node
3-5s  - Container startup (cached image)
5-10s - Readiness checks pass
10s+ - Terminal connects
```

## Health Endpoint Requirements 📡

Your pod must respond to HTTP health checks:

```javascript
// In your pod container app:
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});
```

**Must satisfy:**
- ✓ Listen on port 5000
- ✓ Return HTTP 200 status
- ✓ Respond within 2 seconds
- ✓ Be ready 5 seconds after app starts

## Check Everything Checklist ✅

```
□ K8s cluster running:
  kubectl cluster-info

□ K8s API connection:
  node check-k8s.js
  
□ Docker image exists:
  docker images | grep backend
  
□ Port 5000 exposed:
  docker run -p 5000:5000 backend npm run dev
  
□ Health endpoint works:
  curl http://localhost:5000/health
  
□ DOCKER_IMAGE env var set (if custom):
  echo $DOCKER_IMAGE
  
□ Readiness probes in pod spec:
  grep -A 5 "readinessProbe" index.js
  
□ Terminal timeout is 60+ seconds:
  grep "waitForPodReady" terminal.handler.js
```

## Real-time Debugging 🎯

Run in separate terminals:

**Terminal 1: Watch pod status**
```bash
watch -n 1 'kubectl get pods -n default | grep user-pod'
```

**Terminal 2: Watch pod events**
```bash
kubectl get events -n default --watch
```

**Terminal 3: Tail pod logs**
```bash
kubectl logs -f user-pod-xxxx -n default
```

**Terminal 4: Start backend server**
```bash
npm run dev
```

Now all three are streaming, you'll see pod transitions in real-time.

