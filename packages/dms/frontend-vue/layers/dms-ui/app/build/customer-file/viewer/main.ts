import { createApp } from "vue";
import { FILE_DATA_ID, FILE_ROOT_ID } from "../customerFile";
import { CustomerFile } from "./CustomerFile";
import "./viewer.css";
import "./flows.css";
import "./questions.css";

const data = document.getElementById(FILE_DATA_ID)?.textContent;
if (data) {
  createApp(CustomerFile, { file: JSON.parse(data) }).mount(`#${FILE_ROOT_ID}`);
}
