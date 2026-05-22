import React from "react";
import styles from "./Loader.module.css";

interface LoaderProps {
  message?: string;
  size?: "small" | "medium" | "large";
}

const Loader: React.FC<LoaderProps> = ({ message = "Loading...", size = "medium" }) => {
  return (
    <div className={`${styles.loader} ${styles[size]}`}>
      <div className={styles.spinner}></div>
      {message && <p className={styles.message}>{message}</p>}
    </div>
  );
};

export default Loader;
