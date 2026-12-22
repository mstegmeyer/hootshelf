var ExtensionPreprocessingJS = {
  run: function (arguments) {
    var result = {
      url: document.URL || "",
      title: document.title || "",
      isbn: "",
    };
    try {
      var scripts = document.querySelectorAll('script[type="application/ld+json"]');
      for (var i = 0; i < scripts.length && !result.isbn; i++) {
        var raw = scripts[i].textContent || "";
        var match = raw.match(/"(?:isbn|gtin13|gtin)"\s*:\s*"([^"]+)"/i);
        if (match && match[1]) result.isbn = match[1];
      }
      if (!result.isbn) {
        var meta = document.querySelector(
          'meta[property="book:isbn"], meta[name="isbn"], meta[name="citation_isbn"], meta[itemprop="isbn"]'
        );
        if (meta && meta.content) result.isbn = meta.content;
      }
      if (!result.isbn) {
        var item = document.querySelector('[itemprop="isbn"]');
        if (item && item.textContent) result.isbn = item.textContent.trim();
      }
      if (!result.isbn && document.body && document.body.innerText) {
        var textMatch = document.body.innerText.match(
          /(?:ISBN(?:-?1[03])?|EAN)\s*[:#]?\s*(97[89](?:[\s-]?[0-9]){10}|(?:[0-9][\s-]?){9}[0-9Xx])/i
        );
        if (textMatch && textMatch[1]) result.isbn = textMatch[1];
      }
      var og = document.querySelector('meta[property="og:title"]');
      if (og && og.content) result.title = og.content;
    } catch (e) {}
    arguments.completionFunction(result);
  },
  finalize: function () {},
};
