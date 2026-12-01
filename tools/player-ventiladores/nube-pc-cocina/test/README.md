Prueba de la nube de AdmiraNeXT05 sin Cloudflare: se empaqueta el Worker con un DurableObject falso y se prueba.

    npx -y esbuild@0.24 ../worker.mjs --bundle --format=esm --platform=neutral --alias:cloudflare:workers=./shim.mjs --outfile=worker.bundle.mjs
    node --test worker.test.mjs
