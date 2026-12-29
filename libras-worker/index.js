
export default {
  async fetch(request, env) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    if (request.method !== "GET") {
      return new Response("Método no permitido", {
        status: 405,
        headers: corsHeaders
      });
    }

    const requestUrl = new URL(request.url);

    // 1. BÚSQUEDA DE LIBROS EN GUTENDEX

    const searchQuery = requestUrl.searchParams.get("search");

    if (searchQuery !== null) {
      if (!searchQuery.trim()) {
        return new Response("Escribe un título o autor", {
          status: 400,
          headers: corsHeaders
        });
      }

      try {
        const gutendexUrl = new URL("https://gutendex.com/books/");
        gutendexUrl.searchParams.set("search", searchQuery.trim());

        const response = await fetch(gutendexUrl.toString(), {
          headers: {
            "Accept": "application/json",
            "User-Agent": "Libras-Book-Search/1.0"
          }
        });

        if (!response.ok) {
          return new Response(
            "Gutendex no está disponible. Código: " + response.status,
            {
              status: response.status,
              headers: corsHeaders
            }
          );
        }

        const data = await response.json();

        return new Response(JSON.stringify(data), {
          status: 200,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store"
          }
        });

      } catch (error) {
        return new Response(
          "Error al buscar libros: " + error.message,
          {
            status: 502,
            headers: corsHeaders
          }
        );
      }
    }

    // 2. DESCARGA DE LIBROS EPUB

    const downloadUrl = requestUrl.searchParams.get("url");

    if (!downloadUrl) {
      return new Response("Falta la dirección del EPUB o la búsqueda", {
        status: 400,
        headers: corsHeaders
      });
    }

    let epubUrl;

    try {
      epubUrl = new URL(downloadUrl);
    } catch {
      return new Response("Dirección no válida", {
        status: 400,
        headers: corsHeaders
      });
    }

    if (
      epubUrl.protocol !== "https:" ||
      epubUrl.hostname !== "www.gutenberg.org" ||
      !/^\/ebooks\/\d+\.epub3?\.(images|noimages)$/.test(epubUrl.pathname)
    ) {
      return new Response("Descarga no autorizada", {
        status: 403,
        headers: corsHeaders
      });
    }

    try {
      const response = await fetch(epubUrl.toString(), {
        headers: {
          "User-Agent": "Libras-EPUB-Downloader/1.0"
        }
      });

      if (!response.ok) {
        return new Response("Gutenberg no pudo entregar el EPUB", {
          status: response.status,
          headers: corsHeaders
        });
      }

      return new Response(response.body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/epub+zip",
          "Cache-Control": "no-store"
        }
      });

    } catch (error) {
      return new Response("Error al descargar: " + error.message, {
        status: 502,
        headers: corsHeaders
      });
    }
  }
};
