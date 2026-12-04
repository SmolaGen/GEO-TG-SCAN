import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
    globalIgnores(["python_backend/static/vendor/**"]),
    {
        extends: [...next],
    },
]);
