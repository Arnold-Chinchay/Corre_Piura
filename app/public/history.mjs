const udep = ["Universidad de Piura", "https://www.udep.edu.pe/hoy/2023/04/conviviendo-con-el-nino-y-el-rio-piura-que-hemos-aprendido-en-mas-de-100-anos/"];

export const chapters = [
  {
    year: "1982–83",
    photo: "historia/1982-83.webp",
    es: {
      title: "Cuando las calles se llenaron de agua",
      text: "Cuando el mar frente a la costa norte se calienta más de lo habitual, El Niño puede traer lluvias intensas. En 1983, el agua inundó calles de Piura. Las lluvias dañaron una torre de la iglesia del Carmen y la crecida derribó el puente Independencia.",
      alt: "Fotografía en blanco y negro de vecinos que trasladan muebles y pertenencias por una calle inundada."
    },
    en: {
      title: "When the streets filled with water",
      text: "When the sea off Peru’s northern coast gets warmer than usual, El Niño can bring heavy rain. In 1983, water flooded Piura’s streets. The rains damaged a tower of El Carmen church and the swollen river brought down Independencia Bridge.",
      alt: "Black-and-white photo of residents carrying furniture and belongings along a flooded street."
    },
    sources: [udep, ["SENAMHI", "https://www.gob.pe/institucion/senamhi/pages/9297-fenomeno-el-nino"]]
  },
  {
    year: "1997–98",
    photo: "historia/1997-98.webp",
    es: {
      title: "La caída del puente Bolognesi",
      text: "Para quienes iban de Piura a Castilla, cruzar el puente Bolognesi era parte de la rutina. En 1998, la fuerza del río socavó sus apoyos y el puente cayó. De un día para otro, los vecinos perdieron uno de los caminos que unían las dos orillas.",
      alt: "Un tramo del puente ha caído y el agua turbia del río pasa entre los dos extremos."
    },
    en: {
      title: "The loss of Bolognesi Bridge",
      text: "Crossing Bolognesi Bridge was a daily routine for many people travelling between Piura and Castilla. In 1998, the river washed away the soil beneath its supports and the bridge collapsed. Overnight, neighbours lost one of the routes connecting the two banks.",
      alt: "Muddy river water flows between the two ends of a partially collapsed bridge."
    },
    sources: [udep, ["PIRHUA", "https://pirhua.udep.edu.pe/backend/api/core/bitstreams/cfe1bdbc-bb6b-409b-ab0a-6349720c845d/content#page=59"]]
  },
  {
    year: "2017",
    photo: "historia/2017.webp",
    es: {
      title: "Volver a jugar en Catacaos",
      text: "El 27 de marzo, el río Piura se desbordó. En Pedregal Grande, Maribel y su hija pasaron la noche en el techo de su casa. Más tarde, Maribel se hizo voluntaria en la Carpa de la Alegría, donde niñas y niños pudieron volver a jugar juntos.",
      alt: "Una mujer y un grupo de niñas y niños posan a la entrada de una carpa."
    },
    en: {
      title: "Playing together again in Catacaos",
      text: "On March 27, the Piura River burst its banks. In Pedregal Grande, Maribel and her daughter spent the night on their roof. Later, Maribel volunteered at the Carpa de la Alegría, a tent where local children could play together again.",
      alt: "A woman and a group of children pose at the entrance to a tent."
    },
    sources: [udep, ["UNICEF Perú", "https://www.unicef.org/peru/historias/blog-carpa-alegria-cambio-vidas-pedregal-grande-piura-norte-lluvias-fenomeno-el-nino"]]
  },
  {
    year: "2026",
    photo: "historia/2026.webp",
    es: {
      title: "Por qué corremos en Piura",
      text: "La ola del juego representa la crecida del río. El 30 de noviembre de 2026, la comisión ENFEN mantuvo la alerta de El Niño Costero y pronosticó que el río Piura llevaría mucha más agua de lo habitual. Consulta los últimos comunicados para conocer la situación actual.",
      alt: "Vista aérea de una avenida inundada junto a viviendas y un centro comercial."
    },
    en: {
      title: "Why we run in Piura",
      text: "The wave in the game stands for the rising river. On November 30, 2026, Peru’s ENFEN commission kept the coastal El Niño alert in place and forecast much higher flows than usual in the Piura River. Check the latest bulletins for current conditions.",
      alt: "Aerial view of a flooded avenue beside homes and a shopping centre."
    },
    sources: [["ENFEN 21-2026", "https://repositorio.imarpe.gob.pe/items/553759dc-9c54-468b-a8d4-dde67e2644b1/full"],
      ["ENFEN", "https://enfen.imarpe.gob.pe/comunicados/"]]
  }
];

export function setupHistory($, tr) {
  const dialog = $("history");
  const last = chapters.length - 1;
  let current = 0;
  const years = chapters.map(({ year }, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = year;
    button.onclick = () => show(index);
    $("years").append(button);
    return button;
  });

  function show(index) {
    current = index;
    const lang = document.documentElement.lang;
    const chapter = chapters[index];
    const copy = chapter[lang];
    years.forEach((btn, i) => btn.setAttribute("aria-pressed", String(i === index)));
    $("memoryArt").alt = copy.alt;
    $("memoryArt").src = chapter.photo;
    $("chapterTitle").textContent = copy.title;
    $("chapterText").textContent = copy.text;
    $("references").replaceChildren(...chapter.sources.map(([name, url]) => {
      const link = document.createElement("a");
      link.textContent = name === "ENFEN" ? (lang === "es" ? "Últimos comunicados" : "Latest bulletins") : name;
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      return link;
    }));
    $("progress").textContent = (index + 1) + " / " + chapters.length;
    $("previous").disabled = index === 0;
    $("forward").querySelector("span").textContent = tr(index === last ? "returnHome" : "next");
    $("forward").querySelector("svg").toggleAttribute("hidden", index === last);
    dialog.scrollTop = 0;
  }

  $("historyBtn").onclick = () => {
    show(0);
    dialog.showModal();
    years[0].focus();
  };
  $("previous").onclick = () => {
    show(current - 1);
    if (!current) years[0].focus();
  };
  $("forward").onclick = () => current === last ? dialog.close() : show(current + 1);
  dialog.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = current + (event.key === "ArrowRight" ? 1 : -1);
    if (next >= 0 && next <= last) {
      show(next);
      years[next].focus();
    }
  });
}
