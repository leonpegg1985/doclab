// Import this first in a test file: it makes the process look like a browser page (see dom/window.ts), before the library's modules are loaded.
//   import "../testing/setup";
//   import "./index";
import { installDom } from "./dom/window";

installDom();
