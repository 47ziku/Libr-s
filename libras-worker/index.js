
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


    // 0. BÚSQUEDA DE LIBROS EN INTERNET ARCHIVE

    const archiveSearch = requestUrl.searchParams.get("source") === "archive"
      ? requestUrl.searchParams.get("search")
      : null;

    if (archiveSearch !== null) {
      if (!archiveSearch.trim()) {
        return new Response("Escribe un título o autor", {
          status: 400,
          headers: corsHeaders
        });
      }

      try {
        const term = archiveSearch.trim().replace(/\\/g, " ").replace(/"/g, '\\"');

        const archiveUrl = new URL("https://archive.org/advancedsearch.php");

        archiveUrl.searchParams.set(
          "q",
          `mediatype:texts AND language:spa AND (title:"${term}" OR creator:"${term}")`
        );

        archiveUrl.searchParams.set(
          "fl[]",
          "identifier,title,creator"
        );
        archiveUrl.searchParams.set("rows", "20");
        archiveUrl.searchParams.set("page", "1");
        archiveUrl.searchParams.set("output", "json");

        const response = await fetch(archiveUrl.toString());

        if (!response.ok) {
          throw new Error("Internet Archive respondió con código " + response.status);
        }

        const data = await response.json();

        const restrictedCollections = [
          "printdisabled",
          "inlibrary",
          "controlleddigitallending"
        ];

        const checkedBooks = await Promise.all(
          (data.response?.docs || []).map(async book => {
            try {
              const metadataResponse = await fetch(
                "https://archive.org/metadata/" +
                encodeURIComponent(book.identifier)
              );

              if (!metadataResponse.ok) return null;

              const metadata = await metadataResponse.json();
              const info = metadata.metadata || {};

              if (
                info.licenseurl !==
                "http://creativecommons.org/publicdomain/mark/1.0/"
              ) {
                return null;
              }

              const collections = Array.isArray(info.collection)
                ? info.collection
                : [info.collection || ""];

              if (
                collections.some(collection =>
                  restrictedCollections.includes(
                    String(collection).toLowerCase()
                  )
                )
              ) {
                return null;
              }

              const files = metadata.files || [];

              const epub = files.find(file =>
                file.name?.toLowerCase().endsWith(".epub") &&
                !file.name.toLowerCase().includes("lcp") &&
                file.source !== "metadata"
              );

              const pdf = files.find(file =>
                file.name?.toLowerCase().endsWith(".pdf") &&
                !file.name.toLowerCase().includes("encrypted") &&
                file.source !== "metadata"
              );

              if (!epub && !pdf) return null;

              return {
                source: "Internet Archive",
                identifier: book.identifier,
                title: info.title || book.title || "",
                creator: info.creator || book.creator || "",
                language: info.language || "",
                license: info.licenseurl,
                epub: epub
                  ? "https://archive.org/download/" +
                    encodeURIComponent(book.identifier) + "/" +
                    encodeURIComponent(epub.name)
                  : null,
                pdf: pdf
                  ? "https://archive.org/download/" +
                    encodeURIComponent(book.identifier) + "/" +
                    encodeURIComponent(pdf.name)
                  : null
              };

            } catch {
              return null;
            }
          })
        );

        return new Response(
          JSON.stringify({
            source: "Internet Archive",
            total: checkedBooks.filter(Boolean).length,
            results: checkedBooks.filter(Boolean)
          }),
          {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store"
            }
          }
        );

      } catch (error) {
        return new Response(
          "Error al buscar en Internet Archive: " + error.message,
          {
            status: 502,
            headers: corsHeaders
          }
        );
      }
    }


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


    // 2. DESCARGA DE LIBROS DE INTERNET ARCHIVE

    const archiveId = requestUrl.searchParams.get("archiveId");
    const archiveFile = requestUrl.searchParams.get("file");

    if (archiveId !== null || archiveFile !== null) {
      if (
        !archiveId ||
        !archiveFile ||
        !/^[a-zA-Z0-9._-]+$/.test(archiveId) ||
        !/^[a-zA-Z0-9._-]+\.(epub|pdf)$/i.test(archiveFile)
      ) {
        return new Response("Solicitud de descarga no válida", {
          status: 400,
          headers: corsHeaders
        });
      }

      try {
        const metadataResponse = await fetch(
          "https://archive.org/metadata/" + encodeURIComponent(archiveId)
        );

        if (!metadataResponse.ok) {
          throw new Error("No se pudieron comprobar los metadatos");
        }

        const metadata = await metadataResponse.json();
        const info = metadata.metadata || {};

        if (
          info.licenseurl !==
          "http://creativecommons.org/publicdomain/mark/1.0/"
        ) {
          return new Response("Licencia no autorizada", {
            status: 403,
            headers: corsHeaders
          });
        }

        const collections = Array.isArray(info.collection)
          ? info.collection
          : [info.collection || ""];

        const restricted = [
          "printdisabled",
          "inlibrary",
          "controlleddigitallending"
        ];

        if (collections.some(item =>
          restricted.includes(String(item).toLowerCase())
        )) {
          return new Response("Libro con acceso restringido", {
            status: 403,
            headers: corsHeaders
          });
        }

        const fileEntry = (metadata.files || []).find(file =>
          file.name === archiveFile &&
          file.source !== "metadata"
        );

        if (!fileEntry) {
          return new Response("Archivo no encontrado", {
            status: 404,
            headers: corsHeaders
          });
        }

        const extension = archiveFile.split(".").pop().toLowerCase();

        if (!["epub", "pdf"].includes(extension)) {
          return new Response("Formato no permitido", {
            status: 403,
            headers: corsHeaders
          });
        }

        const downloadUrl =
          "https://archive.org/download/" +
          encodeURIComponent(archiveId) + "/" +
          encodeURIComponent(archiveFile);

        const downloadResponse = await fetch(downloadUrl);

        if (!downloadResponse.ok) {
          throw new Error(
            "Internet Archive respondió con código " +
            downloadResponse.status
          );
        }

        return new Response(downloadResponse.body, {
          status: 200,
          headers: {
            ...corsHeaders,
            "Content-Type": extension === "epub"
              ? "application/epub+zip"
              : "application/pdf",
            "Content-Disposition":
              'attachment; filename="' + archiveFile + '"',
            "Cache-Control": "no-store"
          }
        });

      } catch (error) {
        return new Response(
          "Error al descargar de Internet Archive: " + error.message,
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
