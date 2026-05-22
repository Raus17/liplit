import express from "express";
import { copyS3Folder } from "../controller/aws.controller.js";

const app = express();

app.post("/projects", copyS3Folder);

export default app;