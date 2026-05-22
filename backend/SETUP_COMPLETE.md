# 🎉 Replit Clone - Kubernetes Setup Complete!

## ✅ What's Been Created

Your backend is now ready for Kubernetes deployment on Minikube! Here's what was set up:

### 📦 Files Created

#### **Docker**
- ✅ `Dockerfile` - Multi-stage build using node:22-alpine with health checks
- ✅ `.dockerignore` - Optimized Docker build context

#### **Code Updates**
- ✅ `index.js` - Enhanced with:
  - Kubernetes API integration
  - Per-user pod creation on Socket.io connect
  - 5-minute idle timeout with auto-cleanup
  - Graceful shutdown handling
  - Health check endpoint (`/health`)
- ✅ `package.json` - Added `@kubernetes/client-node` dependency

#### **Kubernetes Manifests** (`k8s/`)
- ✅ `01-namespace-rbac.yaml` - Namespace, ServiceAccount, ClusterRole, ClusterRoleBinding
- ✅ `02-configmap.yaml` - Non-sensitive environment variables
- ✅ `03-secret.yaml` - AWS credentials (needs your values)
- ✅ `04-deployment.yaml` - 2 replicas, 512Mi RAM, 5Gi storage
- ✅ `05-service.yaml` - ClusterIP service with session affinity
- ✅ `06-ingress.yaml` - Nginx ingress routing to `replit.local`

#### **Documentation**
- ✅ `README_K8S.md` - Quick start guide and architecture overview
- ✅ `DEPLOYMENT_GUIDE.md` - Comprehensive deployment instructions
- ✅ `setup.bat` - Windows quick-start automation script
- ✅ `setup.sh` - Linux/macOS quick-start automation script
- ✅ `SETUP_COMPLETE.md` - This file!

---

## 🚀 Quick Start (Choose One)

### **Option A: Automated Setup (Recommended for Windows)**
```bash
# Build image and deploy everything
.\setup.bat --build

# When prompted, enter your AWS credentials
# Then in a new terminal:
minikube tunnel
```

### **Option B: Automated Setup (Linux/macOS)**
```bash
chmod +x setup.sh
./setup.sh --build
```

### **Option C: Manual Deployment**
```bash
# Build image
minikube image build -t replit-backend:latest .

# Edit secret with your AWS credentials
# Edit: k8s/03-secret.yaml

# Deploy all
kubectl apply -f k8s/

# Start tunnel (new terminal)
minikube tunnel
```

---

## 📋 Pre-Deployment Checklist

- [ ] Minikube is installed and running: `minikube status`
- [ ] kubectl is installed: `kubectl version --client`
- [ ] Docker is installed: `docker --version`
- [ ] AWS S3 credentials are ready
- [ ] You have AWS Region, Access Key, Secret Key, and Bucket Name

---

## ⚡ Key Architecture Features

### **Per-User Pod Creation**
- When a client connects via Socket.io with `repliId`
- Backend automatically creates a K8s pod: `user-pod-{repliId}`
- Pod runs isolated Node.js environment for that user

### **Auto-Cleanup (5-Minute Idle)**
- No activity → Pod self-terminates after 5 minutes
- User disconnects → Pod deleted immediately
- Data synced to S3 before deletion

### **Resource Limits**
- Each pod: **512Mi RAM**, **5Gi storage**
- CPU: 100m request, 500m limit
- Backend deployment: **2 replicas** for HA

### **Pod Creation Flow**
```
Client connects → Socket.io "init" event
         ↓
Backend checks REPLI_ID
         ↓
K8s API creates user pod
         ↓
Pod runs isolated backend instance
         ↓
5 min idle OR disconnect → Pod deleted
         ↓
Data persists in S3
```

---

## 🔧 Configuration Files to Edit

### **Must Edit Before Deploying:**
```bash
# File: k8s/03-secret.yaml
AWS_REGION: "us-east-1"              # ← Change to your region
AWS_ACCESS_KEY_ID: "your-key-id"      # ← Change to your key
AWS_SECRET_ACCESS_KEY: "your-secret"  # ← Change to your secret
S3_BUCKET: "your-bucket-name"        # ← Change to your bucket
```

### **Optional Customization:**
```bash
# Adjust resources:
# File: k8s/04-deployment.yaml
# Lines: resources.limits, replicas, storage.sizeLimit

# Adjust idle timeout:
# File: index.js
# Line: const IDLE_TIMEOUT = 5 * 60 * 1000;

# Adjust ingress hostname:
# File: k8s/06-ingress.yaml
# Line: host: replit.local  (change to your domain)
```

---

## 🧪 Testing Commands

```bash
# Build image
minikube image build -t replit-backend:latest .

# Deploy
kubectl apply -f k8s/

# Check status
kubectl get pods -n replit-ns
kubectl get svc -n replit-ns
kubectl get ingress -n replit-ns

# Test health endpoint
curl http://replit.local/health

# View logs
kubectl logs -f -n replit-ns deployment/replit-backend

# Watch user pods get created
kubectl get pods -n replit-ns -l app=replit-user-pod -w
```

---

## 📚 Documentation Files

1. **README_K8S.md** - Quick reference guide
2. **DEPLOYMENT_GUIDE.md** - Full deployment walkthrough with troubleshooting
3. **SOCKET_EVENTS.md** - Socket.io event documentation (existing)
4. **setup.bat / setup.sh** - Automated deployment scripts

---

## 🎯 Next: Multi-Language Support

Currently set to Node.js. To add Python, Java, Go support:

1. Create separate Dockerfile for each language
2. Store image tags per language: `replit-python:latest`, `replit-java:latest`
3. Update `index.js` to detect language in `repliId` or from client
4. Pass language-specific image to pod creation

Example:
```javascript
const language = detectLanguage(repliId);
const image = {
  'node': 'replit-backend:latest',
  'python': 'replit-python:latest',
  'java': 'replit-java:latest'
}[language];

pod.spec.containers[0].image = image;
```

---

## ⚠️ Important Notes

### **Development Only (Minikube)**
- Credentials stored as base64-encoded K8s Secrets
- Not encrypted at rest - for dev/testing only
- Use kubeseal or External Secrets Operator for production

### **Data Persistence**
- User workspace: Temporary `emptyDir` (lost if pod crashes)
- User code: Synced to S3 (persistent)
- Use PersistentVolumes for production

### **WebSocket Configuration**
- Ingress configured for WebSocket support
- Socket.io falls back to HTTP polling if needed
- Supports both WebSocket and polling transports

---

## 📞 Troubleshooting Quick Links

| Issue | Solution |
|-------|----------|
| Pods won't start | Check logs: `kubectl logs -n replit-ns <pod>` |
| Can't reach `replit.local` | Run `minikube tunnel` in new terminal |
| Image not found | Rebuild: `minikube image build -t replit-backend:latest .` |
| AWS credentials error | Verify secret: `kubectl get secret -n replit-ns` |
| K8s API error | Check RBAC: `kubectl get clusterrolebinding \| grep replit` |

See **DEPLOYMENT_GUIDE.md** for detailed troubleshooting.

---

## 🎓 Learning Resources

- **Kubernetes**: https://kubernetes.io/docs/
- **Minikube**: https://minikube.sigs.k8s.io/
- **Socket.io**: https://socket.io/docs/
- **Docker**: https://docs.docker.com/
- **Node.js**: https://nodejs.org/docs/

---

## ✨ You're All Set!

Your Replit clone backend is ready for Kubernetes! 

**Next Steps:**
1. Run `.\setup.bat --build` (Windows) or `./setup.sh --build` (Linux/macOS)
2. Provide AWS credentials when prompted
3. Wait for deployment to complete
4. Test with `curl http://replit.local/health`
5. Connect your frontend to `ws://replit.local`

**Happy deploying! 🚀**

---

Built with ❤️ for Replit Clone on Minikube
