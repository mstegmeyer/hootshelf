const genres = {
  title: "Genres",
  add: "Add genre",
  addTitle: "Add a genre",
  addSubmit: "Add",
  rename: "Rename",
  renameTitle: "Rename {{name}}",
  menu: "More for {{name}}",
  name: "Name",
  save: "Save",
  delete: "Delete genre",
  deleted: "{{name}} deleted",
  exists: "There is already a genre with this name.",
  books_one: "{{count}} book",
  books_other: "{{count}} books",
  empty: "No genres. Add the first one, such as Crime or Cookbook.",
  noSelection: "Select a genre to rename or delete it.",
  genre: "Genre",
  none: "No genre",
  gone: "a genre that is gone",
  edit: "Edit genres",
  find: "Find a genre",
  noneFound: "No genre has this name.",
  all: "All genres",
  builtIn: {
    novel: "Novel",
    crime: "Crime",
    thriller: "Thriller",
    fantasy: "Fantasy",
    "science-fiction": "Science fiction",
    "historical-novel": "Historical novel",
    romance: "Romance",
    horror: "Horror",
    humour: "Humour",
    classic: "Classic",
    "childrens-book": "Children's book",
    "young-adult": "Young adult",
    comic: "Comic & graphic novel",
    "poetry-drama": "Poetry & drama",
    "non-fiction": "Non-fiction",
    biography: "Biography",
    history: "History",
    "politics-society": "Politics & society",
    "science-nature": "Science & nature",
    guide: "Guide & self-help",
    cookbook: "Cookbook",
    "travel-guide": "Travel guide",
    "art-photography": "Art & photography",
    reference: "Reference",
  },
};

export default genres;

declare module "../types.ts" {
  interface Namespaces {
    genres: typeof genres;
  }
}
