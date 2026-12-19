import "./message-listener";
import "./context-menu";
import "./active-window";
import { collectUnusedImages, removeRetiredDatabases } from "@app/storage/databases";

removeRetiredDatabases().catch((error: unknown) => console.error("Cannot remove the retired editor inbox:", error));
collectUnusedImages().catch((error: unknown) => console.error("Cannot delete unused images:", error));
