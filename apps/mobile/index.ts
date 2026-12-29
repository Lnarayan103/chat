import { ensureHermesCsprng } from "./src/crypto/hermesPolyfill";
ensureHermesCsprng();

import { registerRootComponent } from "expo";
import App from "./src/App";

registerRootComponent(App);
