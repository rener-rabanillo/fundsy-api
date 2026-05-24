import path from "node:path";
import express from "express";
import cookieParser from "cookie-parser";
import "dotenv/config";

const app = express();
const HOST = process.env.HOST;
const PORT = process.env.PORT;
const __dirname = import.meta.dirname;

// Third-party Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.listen(PORT, HOST, () => {
    console.log(`Server running on port ${PORT}`);
});