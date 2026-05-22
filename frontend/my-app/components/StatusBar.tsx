"use client";

import React from "react";
import styles from "./StatusBar.module.css";

interface StatusBarProps {
  isLoading?: boolean;
  isSaving?: boolean;
  message?: string;
}

const StatusBar: React.FC<StatusBarProps> = ({
  isLoading = false,
  isSaving = false,
  message = "",
}) => {
  const getStatus = () => {
    if (isLoading) return { text: "Loading...", icon: "⏳", className: styles.loading };
    if (isSaving) return { text: "Saving changes...", icon: "💾", className: styles.saving };
    return { text: message || "Ready", icon: "✓", className: styles.ready };
  };

  const status = getStatus();

  return (
    <div className={`${styles.statusBar} ${status.className}`}>
      <span className={styles.icon}>{status.icon}</span>
      <span className={styles.text}>{status.text}</span>
    </div>
  );
};

export default StatusBar;
