#!/bin/bash
# Quick Start Script for Replit Clone Kubernetes Deployment
# Usage: ./setup.sh [--build] [--tunnel]

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Functions
print_header() {
    echo -e "${BLUE}╔════════════════════════════════════════════════════════╗${NC}"
    echo -e "${BLUE}║${NC} $1"
    echo -e "${BLUE}╚════════════════════════════════════════════════════════╝${NC}"
}

print_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

check_prerequisite() {
    if ! command -v $1 &> /dev/null; then
        print_error "$1 is not installed"
        return 1
    fi
    print_info "$1 found ✓"
    return 0
}

# Main script
main() {
    print_header "Replit Clone Kubernetes Setup"
    
    BUILD_IMAGE=false
    START_TUNNEL=false
    
    # Parse arguments
    for arg in "$@"; do
        case $arg in
            --build)
                BUILD_IMAGE=true
                shift
                ;;
            --tunnel)
                START_TUNNEL=true
                shift
                ;;
            *)
                ;;
        esac
    done
    
    # Check prerequisites
    print_header "1. Checking Prerequisites"
    check_prerequisite "minikube" || exit 1
    check_prerequisite "kubectl" || exit 1
    check_prerequisite "docker" || exit 1
    
    # Check minikube status
    print_header "2. Checking Minikube Status"
    if ! minikube status &> /dev/null; then
        print_warning "Minikube not running. Starting..."
        minikube start --cpus=4 --memory=4096
    else
        print_info "Minikube is running ✓"
    fi
    
    # Enable ingress addon
    print_header "3. Enabling Ingress Addon"
    minikube addons enable ingress
    print_info "Waiting for ingress controller..."
    sleep 5
    kubectl wait --namespace ingress-nginx \
        --for=condition=ready pod \
        --selector=app.kubernetes.io/component=controller \
        --timeout=120s 2>/dev/null || print_warning "Ingress may not be fully ready yet"
    
    # Build Docker image
    if [ "$BUILD_IMAGE" = true ]; then
        print_header "4. Building Docker Image"
        print_info "Building for minikube..."
        minikube image build -t replit-backend:latest .
        print_info "Docker image built ✓"
    else
        print_info "Skipping image build (use --build to rebuild)"
    fi
    
    # Ask for AWS credentials
    print_header "5. AWS Credentials Configuration"
    print_warning "Please provide AWS credentials (you'll be prompted)"
    
    if [ -z "$AWS_REGION" ]; then
        read -p "Enter AWS Region [us-east-1]: " AWS_REGION
        AWS_REGION=${AWS_REGION:-us-east-1}
    fi
    
    if [ -z "$AWS_ACCESS_KEY_ID" ]; then
        read -sp "Enter AWS Access Key ID: " AWS_ACCESS_KEY_ID
        echo
    fi
    
    if [ -z "$AWS_SECRET_ACCESS_KEY" ]; then
        read -sp "Enter AWS Secret Access Key: " AWS_SECRET_ACCESS_KEY
        echo
    fi
    
    if [ -z "$S3_BUCKET" ]; then
        read -p "Enter S3 Bucket Name: " S3_BUCKET
    fi
    
    # Update secret
    print_header "6. Updating Kubernetes Secret"
    
    # Create temporary secret manifest
    cat > /tmp/secret-temp.yaml <<EOF
apiVersion: v1
kind: Secret
metadata:
  name: replit-aws-credentials
  namespace: replit-ns
type: Opaque
stringData:
  AWS_REGION: "$AWS_REGION"
  AWS_ACCESS_KEY_ID: "$AWS_ACCESS_KEY_ID"
  AWS_SECRET_ACCESS_KEY: "$AWS_SECRET_ACCESS_KEY"
  S3_BUCKET: "$S3_BUCKET"
EOF
    
    # Deploy manifests
    print_header "7. Deploying Kubernetes Manifests"
    
    print_info "Creating namespace and RBAC..."
    kubectl apply -f k8s/01-namespace-rbac.yaml
    
    print_info "Creating ConfigMap..."
    kubectl apply -f k8s/02-configmap.yaml
    
    print_info "Creating Secret with AWS credentials..."
    kubectl apply -f /tmp/secret-temp.yaml
    rm /tmp/secret-temp.yaml
    
    print_info "Deploying backend..."
    kubectl apply -f k8s/04-deployment.yaml
    
    print_info "Creating service..."
    kubectl apply -f k8s/05-service.yaml
    
    print_info "Creating ingress..."
    kubectl apply -f k8s/06-ingress.yaml
    
    # Wait for deployment
    print_header "8. Waiting for Deployment"
    print_info "Waiting for backend pods to be ready..."
    kubectl wait --for=condition=available --timeout=300s \
        deployment/replit-backend -n replit-ns 2>/dev/null || \
        print_warning "Deployment may still be starting"
    
    # Get deployment info
    print_header "9. Deployment Information"
    
    MINIKUBE_IP=$(minikube ip)
    INGRESS_IP=$(kubectl get ingress replit-backend-ingress -n replit-ns -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null)
    
    echo -e "Minikube IP: ${GREEN}$MINIKUBE_IP${NC}"
    echo -e "Ingress Host: ${GREEN}replit.local${NC}"
    echo -e "API Endpoint: ${GREEN}http://replit.local${NC}"
    echo -e "Health Check: ${GREEN}http://replit.local/health${NC}"
    
    # Add to hosts file
    print_header "10. Configuring Local DNS"
    if grep -q "replit.local" /etc/hosts 2>/dev/null || grep -q "replit.local" /c/Windows/System32/drivers/etc/hosts 2>/dev/null; then
        print_info "replit.local already in hosts file ✓"
    else
        print_warning "Add this to your hosts file:"
        echo "127.0.0.1  replit.local"
        
        if [[ "$OSTYPE" == "msys" || "$OSTYPE" == "win32" ]]; then
            echo -e "${YELLOW}Windows: C:\\Windows\\System32\\drivers\\etc\\hosts${NC}"
        elif [[ "$OSTYPE" == "darwin"* ]]; then
            echo -e "${YELLOW}macOS: /etc/hosts${NC}"
        else
            echo -e "${YELLOW}Linux: /etc/hosts${NC}"
        fi
    fi
    
    # Verify deployment
    print_header "11. Verifying Deployment"
    echo -e "\n${BLUE}Pods:${NC}"
    kubectl get pods -n replit-ns
    
    echo -e "\n${BLUE}Services:${NC}"
    kubectl get svc -n replit-ns
    
    echo -e "\n${BLUE}Ingress:${NC}"
    kubectl get ingress -n replit-ns
    
    # Start tunnel if requested
    if [ "$START_TUNNEL" = true ]; then
        print_header "12. Starting Minikube Tunnel"
        print_info "Tunnel running - keep this window open!"
        minikube tunnel
    else
        print_header "✅ Setup Complete!"
        echo -e "\n${GREEN}Next steps:${NC}"
        echo "1. Test health endpoint:"
        echo "   curl http://replit.local/health"
        echo ""
        echo "2. View logs:"
        echo "   kubectl logs -f -n replit-ns deployment/replit-backend"
        echo ""
        echo "3. Start minikube tunnel (in a new terminal):"
        echo "   minikube tunnel"
        echo ""
        echo "4. Connect your frontend to: ws://replit.local"
    fi
}

main "$@"
