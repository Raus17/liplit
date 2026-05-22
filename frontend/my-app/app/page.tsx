"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import axios from "axios";
import Dropdown from "@/components/Dropdown";
import styles from "./page.module.css";

const templateOptions = [
  { label: "Node.js", value: "nodeJS" },
];

export default function Home() {
  const [projectName, setProjectName] = useState("");
  const [templateType, setTemplateType] = useState(templateOptions[0].value);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleCreate = async () => {
    if (!projectName) {
      alert("Please enter a project name");
      return;
    }

    setLoading(true);
    console.log("Creating project with:", { templateType, projectName });
    console.log("Target API URL:", `${process.env.NEXT_PUBLIC_API_URL}/projects`);

    try {
      const response = await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/projects`, {
        templateType,
        id: projectName,
      });

      console.log("Response received:", response.status, response.data);
      
      if (response.status === 200) {
        // Store project ID in localStorage
        localStorage.setItem("projectId", projectName);
        router.push(`/demo?id=${projectName}`);
      }
    } catch (error: any) {
      console.error("Error:", error);
      const errorMessage = error.response?.data?.error || "An error occurred while creating the project";
      alert(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.backgroundBlur}></div>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>Create New Project</h1>
          <p className={styles.subtitle}>Choose your template and give it a name.</p>
        </div>

        <div className={styles.form}>
          <div className={styles.inputGroup}>
            <label className={styles.label}>Project Name</label>
            <input
              type="text"
              className={styles.input}
              placeholder="e.g. my-awesome-app"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
            />
          </div>

          <Dropdown
            label="Template Language"
            options={templateOptions}
            value={templateType}
            onChange={setTemplateType}
          />

          <button
            className={styles.button}
            onClick={handleCreate}
            disabled={loading}
          >
            {loading ? (
              <div className={styles.spinner}></div>
            ) : (
              "Create Project"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
