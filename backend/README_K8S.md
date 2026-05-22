# Replit Clone - Backend Setup Guide

> A real-time code execution platform built with Express, Socket.io, and Kubernetes

## 📋 Project Structure

```
backend/
├── index.js                 # Main server file with K8s integration
├── package.json             # Node dependencies
├── Dockerfile               # Multi-stage Docker build (node:22-alpine)
├── .dockerignore           # Docker build optimization
│
├── controller/
│   └── aws.controller.js    # AWS S3 file operations
│
├── routes/
│   └── project.route.js     # REST API routes
│
├── socket/
│   └── socket.handler.js    # Socket.io real-time handlers
│
├── k8s/                     # Kubernetes manifests
│   ├── 01-namespace-rbac.yaml       # Namespace, ServiceAccount, RBAC
│   ├── 02-configmap.yaml            # Environment configuration
│   ├── 03-secret.yaml               # AWS credentials (edit before deploy)
│   ├── 04-deployment.yaml           # Main deployment (2 replicas)
│   ├── 05-service.yaml              # ClusterIP service
│   └── 06-ingress.yaml              # Nginx ingress routing
│
├── DEPLOYMENT_GUIDE.md      # Comprehensive deployment guide
├── setup.sh                 # Linux/macOS quick-start script
├── setup.bat                # Windows quick-start script
└── README.md                # This file
```

---

## 🚀 Quick Start (Windows)

### 1️⃣ Prerequisites
- [Minikube](https://minikube.sigs.k8s.io/docs/start/) installed
- [kubectl](https://kubernetes.io/docs/tasks/tools/) installed  
- [Docker Desktop](https://www.docker.com/products/docker-desktop) installed
- AWS S3 credentials ready

### 2️⃣ Run Setup Script
```bash
# Build image and deploy everything
.\setup.bat --build

# Or just deploy existing image
.\setup.bat
```

### 3️⃣ Configure AWS Credentials
When prompted, provide:
- AWS Region (e.g., `us-east-1`)
- AWS Access Key ID
- AWS Secret Access Key
- S3 Bucket Name

### 4️⃣ Start Tunnel (in new terminal)
```bash
minikube tunnel
```

### 5️⃣ Test the Deployment
```bash
curl http://replit.local/health
```

---

## 🔧 Manual Deployment Steps

### Build Docker Image
```bash
# For Minikube
minikube image build -t replit-backend:latest .

# Or with Docker
docker build -t replit-backend:latest .
```

### Deploy to Kubernetes
```bash
# Edit secret with AWS credentials first!
# Edit: k8s/03-secret.yaml

# Deploy all manifests
kubectl apply -f k8s/

# Or step by step:
kubectl apply -f k8s/01-namespace-rbac.yaml      # Namespace + RBAC
kubectl apply -f k8s/02-configmap.yaml            # Config
kubectl apply -f k8s/03-secret.yaml               # AWS credentials
kubectl apply -f k8s/04-deployment.yaml           # Backend pods
kubectl apply -f k8s/05-service.yaml              # Service
kubectl apply -f k8s/06-ingress.yaml              # Ingress
```

### Add Local DNS Entry
Edit `C:\Windows\System32\drivers\etc\hosts` (requires admin):
```
127.0.0.1  replit.local
```

### Start Minikube Tunnel
```bash
minikube tunnel
```

---

## 📊 Architecture Overview

```
┌─────────────┐
│   Frontend  │
│ (localhost) │
└──────┬──────┘
       │ Socket.io (ws://replit.local)
       ↓
┌─────────────────────────────────┐
│   Nginx Ingress Controller      │
│  (Kubernetes on Minikube)       │
└──────────┬──────────────────────┘
           │ routes to
           ↓
┌─────────────────────────────────┐
│  Backend Service (ClusterIP)    │
│         Port: 80                │
└──────────┬──────────────────────┘
           │ load balances to
           ↓
┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
│ Replit Backend Pod #1     │  2 replicas
│ - Port: 5000              │  running
│ - Can create user pods    │
│ - 512Mi RAM, 5Gi storage  │
└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘

           ↓ creates (on Socket.io connect)

┌─────────────────────────────────┐
│  User Pod (Dynamic)             │
│  - pod-name: user-pod-{repliId} │
│  - Auto-created per user        │
│  - Auto-deleted after 5min idle │
│  - 512Mi RAM, 5Gi storage       │
└─────────────────────────────────┘

           ↓ syncs to

┌─────────────────────────────────┐
│    AWS S3 Storage               │
│  (Persistent user workspace)    │
└─────────────────────────────────┘
```

---

## 🔌 Socket.io Events

### Client → Server

**`init`** - Initialize user session
```javascript
socket.emit("init", {
  repliId: "user123-project",
  userId: "user123"
});
```
Creates a new pod for this user if not exists.

**`fetchContent`** - Read file content
```javascript
socket.emit("fetchContent", {
  repliId: "user123-project",
  filePath: "src/index.js"
}, (response) => {
  console.log(response.content);
});
```

**Other events** - Auto-extend idle timeout
All Socket.io events reset the 5-minute idle timer.

### Server → Client

**`pod-terminated`** - Pod was destroyed
```javascript
socket.on("pod-terminated", (data) => {
  console.log(data.reason); // "idle-timeout" or "client-disconnect"
});
```

---

## 📝 Environment Variables

### ConfigMap (Non-sensitive)
```yaml
PORT: 5000
FRONTEND_URL: http://localhost:3000
K8S_NAMESPACE: replit-ns
NODE_ENV: production
```

### Secret (Sensitive - AWS credentials)
```yaml
AWS_REGION: us-east-1
AWS_ACCESS_KEY_ID: <your-key>
AWS_SECRET_ACCESS_KEY: <your-secret>
S3_BUCKET: <bucket-name>
```

---

## 🔍 Monitoring & Debugging

### View Logs
```bash
# Main backend
kubectl logs -f -n replit-ns deployment/replit-backend

# Specific pod
kubectl logs -n replit-ns <pod-name>

# User pods
kubectl logs -n replit-ns -l app=replit-user-pod
```

### Check Pod Status
```bash
# List all pods
kubectl get pods -n replit-ns

# Detailed status
kubectl describe pod -n replit-ns <pod-name>

# Watch pods (real-time)
kubectl get pods -n replit-ns -w
```

### Port Forward for Local Testing
```bash
kubectl port-forward -n replit-ns svc/replit-backend-service 5000:80

# Then access at: http://localhost:5000
```

### Exec into Pod (Advanced)
```bash
kubectl exec -it -n replit-ns <pod-name> -- sh
```

---

## ⚙️ Configuration Customization

### Adjust Resource Limits
Edit `k8s/04-deployment.yaml`:
```yaml
resources:
  requests:
    memory: "256Mi"  # Reservation
    cpu: "100m"
  limits:
    memory: "512Mi"  # Hard limit
    cpu: "500m"
```

### Change Idle Timeout
Edit `index.js`:
```javascript
const IDLE_TIMEOUT = 5 * 60 * 1000; // Change to your desired time
```

### Increase Volume Size
Edit `k8s/04-deployment.yaml`:
```yaml
volumes:
  - name: tmp-storage
    emptyDir:
      sizeLimit: 10Gi  # Change from 5Gi
```

### Multiple Replicas
Edit `k8s/04-deployment.yaml`:
```yaml
replicas: 3  # Increase for more availability
```

---

## 🛑 Cleanup

### Delete Everything
```bash
kubectl delete namespace replit-ns
```

### Delete Specific Resources
```bash
kubectl delete deployment -n replit-ns replit-backend
kubectl delete svc -n replit-ns replit-backend-service
kubectl delete ingress -n replit-ns replit-backend-ingress
```

### Reset Minikube
```bash
minikube delete
minikube start
```

---

## ⚠️ Troubleshooting

### Issue: Pods stuck in `CrashLoopBackOff`
```bash
# Check logs
kubectl logs -n replit-ns <pod-name>

# Likely issues:
# - Invalid AWS credentials
# - Image not found
# - S3_BUCKET not set

# Fix: Rebuild and redeploy
minikube image build -t replit-backend:latest .
kubectl rollout restart deployment/replit-backend -n replit-ns
```

### Issue: Can't reach `replit.local`
```bash
# Ensure tunnel is running
minikube tunnel

# Add to hosts file
127.0.0.1  replit.local

# Or use Minikube IP directly
curl http://$(minikube ip)/health
```

### Issue: WebSocket not connecting
```bash
# Check ingress annotations support WebSocket
# k8s/06-ingress.yaml should have:
annotations:
  nginx.ingress.kubernetes.io/websocket-services: "replit-backend-service"
```

### Issue: K8s API connection failed
```bash
# Check RBAC permissions
kubectl get clusterrole replit-backend-role
kubectl get clusterrolebinding replit-backend-rolebinding

# Check service account
kubectl get sa -n replit-ns replit-backend
```

---

## 📚 More Information

- **Full Deployment Guide**: See [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)
- **Kubernetes Docs**: https://kubernetes.io/docs/
- **Minikube Docs**: https://minikube.sigs.k8s.io/
- **Socket.io Docs**: https://socket.io/docs/
- **Express Docs**: https://expressjs.com/

---

## 🎯 Next Steps

1. **Deploy to production** - Use cloud K8s (GKE, EKS, AKS)
2. **Add multi-language support** - Create separate images for Python, Java, etc.
3. **Implement caching** - Add Redis for session management
4. **Monitoring** - Add Prometheus + Grafana dashboards
5. **CI/CD Pipeline** - Automate builds and deployments

---

## 📄 License

MIT

---

**Happy coding! 🚀**
