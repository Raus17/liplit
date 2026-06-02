#!/bin/sh
# Restricted shell wrapper - prevents navigation outside PROJECT_ROOT

PROJECT_ROOT="${PROJECT_ROOT:-.}"

# Convert to absolute path
cd "$PROJECT_ROOT" 2>/dev/null || {
  echo "Error: Cannot access project root: $PROJECT_ROOT" >&2
  exit 1
}

PROJECT_ROOT="$(pwd)"

# Function to validate path is within PROJECT_ROOT
validate_path() {
  local target_path="$1"
  
  # If it's a relative path, prepend current directory
  if [ "${target_path#/}" = "$target_path" ]; then
    target_path="$PWD/$target_path"
  fi
  
  # Resolve . and .. in path
  # Use python for reliable path resolution
  target_path=$(python3 -c "import os; print(os.path.realpath('$target_path'))" 2>/dev/null)
  
  if [ -z "$target_path" ]; then
    return 1
  fi
  
  # Check if target is within PROJECT_ROOT
  case "$target_path" in
    "$PROJECT_ROOT"*) return 0 ;;
    *) return 1 ;;
  esac
}

# Function to override cd command
cd_restricted() {
  local target="${1:-.}"
  
  if validate_path "$target"; then
    builtin cd "$target" || return 1
  else
    echo "⛔ Access denied: Cannot navigate outside project directory ($PROJECT_ROOT)" >&2
    return 1
  fi
}

# Function to override ls to hide parent directories
ls_restricted() {
  local arg="$1"
  
  # Don't show parent directory navigation
  if [ "$arg" = "-la" ] || [ "$arg" = "-a" ] || [ "$arg" = "-l" ]; then
    /bin/ls "$@" | grep -v '^\.'
  else
    /bin/ls "$@" 2>&1 | grep -v 'Permission denied'
  fi
}

# Override the cd command in the shell
alias cd='cd_restricted'

# Start interactive shell with restricted environment
export PROJECT_ROOT
export PS1="[restricted] \W\$ "

# Remove shell history to prevent viewing other locations
HISTFILE=/dev/null
HISTFILESIZE=0

/bin/sh "$@"
