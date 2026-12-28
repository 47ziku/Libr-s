
export default {
  async fetch(request) {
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
    const downloadUrl = requestUrl.searchParams.get("url");

    if (!downloadUrl) {
      return new Response("Falta la dirección del EPUB", {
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
