import { createApp } from "vue";
import { FILE_DATA_ID, FILE_ROOT_ID } from "../customerFile";
import { CustomerFile } from "./CustomerFile";
import { LIVE_DATA_ID } from "../customerLive";
import "./viewer.css";
import "./flows.css";
import "./questions.css";
import "./canvas.css";

const data = document.getElementById(FILE_DATA_ID)?.textContent;
const live = document.getElementById(LIVE_DATA_ID)?.textContent;
if (data) {
  createApp(CustomerFile, {
    file: JSON.parse(data),
    ...(live && { live: JSON.parse(live) }),
  }).mount(`#${FILE_ROOT_ID}`);
}
