/* CTM Assessment message catalogue: parsons. Edit the JSON only (scripts/check-locales.py).
 * The texts of the shared drag-and-drop input (ui/ctm-parsons-input.js): the
 * headers, the keyboard instructions and the live announcements. The widget
 * reads them with CTMLocales.table("parsons", lang). */
CTMLocales.add("parsons",
/*BEGIN-JSON*/
{
  "$languages": [
    "en",
    "de",
    "nb",
    "nn"
  ],
  "en": {
    "usedHeader": "Construct your solution here:",
    "availableHeader": "Drag from here:",
    "instructions": "To move an item with the keyboard: press Space or Enter to pick it up, use the arrow keys to move it, press Space or Enter to drop it and Escape to cancel. Delete returns a picked-up or focused item.",
    "itemRole": "draggable item",
    "listAvailable": "Available items",
    "listAnswer": {
      "$args": [
        "number"
      ],
      "$t": "Answer list {number}"
    },
    "listCell": {
      "$args": [
        "column",
        "row"
      ],
      "$t": "{column}, {row}"
    },
    "listColumn": {
      "$args": [
        "number"
      ],
      "$t": "Column {number}"
    },
    "listRow": {
      "$args": [
        "number"
      ],
      "$t": "Row {number}"
    },
    "grabbed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Picked up {item}, position {position} of {count} in {list}."
    },
    "moved": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item}, position {position} of {count} in {list}."
    },
    "dropped": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Dropped {item}, position {position} of {count} in {list}."
    },
    "cancelled": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Move cancelled; {item} is back in {list}."
    },
    "returned": {
      "$args": [
        "item"
      ],
      "$t": "{item} returned to the available items."
    },
    "removed": {
      "$args": [
        "item"
      ],
      "$t": "{item} removed from the answer."
    },
    "copied": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "A copy of {item} was added to {list}."
    },
    "firstPosition": "Already first.",
    "lastPosition": "Already last.",
    "noNeighbour": "There is no list in that direction.",
    "cellTaken": "That place is taken.",
    "listFull": {
      "$args": [
        "list"
      ],
      "$t": "There is no free place in {list}."
    },
    "nothingHere": "Nothing to pick up here.",
    "flip": "Switch between vertical and horizontal layout",
    "layoutVertical": "Vertical layout.",
    "layoutHorizontal": "Horizontal layout.",
    "clearAll": "Remove all items from the answer",
    "clearedAll": "All items removed from the answer.",
    "bin": "Drop an item here to remove it",
    "readonly": "The answer is locked.",
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Drag and drop answer: {name}"
    },
    "feedbackChanges": {
      "$args": [
        "n"
      ],
      "$t": "Steps to change: {n}."
    },
    "feedbackMissing": {
      "$args": [
        "keys"
      ],
      "$t": "Missing steps: {keys}."
    },
    "feedbackExtra": {
      "$args": [
        "keys"
      ],
      "$t": "Steps that do not belong: {keys}."
    },
    "feedbackMust": {
      "$args": [
        "before",
        "after"
      ],
      "$t": "{before} must come before {after}."
    },
    "feedbackPlaced": {
      "$args": [
        "right",
        "total"
      ],
      "$t": "Placed correctly: {right} of {total}."
    },
    "flipLabel": "Switch layout",
    "emptyAnswer": "Tap or drag steps here",
    "emptyColumn": "Tap or drag items here",
    "emptyCell": "Tap or drag here",
    "emptyAnswerDrag": "Drag steps here",
    "emptyColumnDrag": "Drag items here",
    "emptyCellDrag": "Drag here",
    "availableHeaderTap": "Tap or drag from here:",
    "emptyAnswerClick": "Click or drag steps here",
    "emptyColumnClick": "Click or drag items here",
    "emptyCellClick": "Click or drag here",
    "availableHeaderClick": "Click or drag from here:",
    "selectedPool": {
      "$args": [
        "item"
      ],
      "$t": "Selected {item}. Tap a column to place it."
    },
    "selectedPoolCell": {
      "$args": [
        "item"
      ],
      "$t": "Selected {item}. Tap an empty cell to place it."
    },
    "selectedPlaced": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Selected {item}, position {position} of {count} in {list}. Use the buttons to move it."
    },
    "selectedPlacedElsewhere": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Selected {item}, position {position} of {count} in {list}. Use the buttons, or tap another column or cell, to move it."
    },
    "deselected": {
      "$args": [
        "item"
      ],
      "$t": "{item} is no longer selected."
    },
    "placed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} added to {list}, position {position} of {count}."
    },
    "moveUp": "Move up",
    "moveDown": "Move down",
    "moveBack": "Return",
    "moveRemove": "Remove",
    "toolsLabel": {
      "$args": [
        "item"
      ],
      "$t": "Move {item}"
    },
    "placeIn": {
      "$args": [
        "list"
      ],
      "$t": "Place in {list}"
    }
  },
  "de": {
    "usedHeader": "Baue hier deine Lösung auf:",
    "availableHeader": "Von hier ziehen:",
    "instructions": "Element mit der Tastatur verschieben: Mit Leertaste oder Eingabetaste aufnehmen, mit den Pfeiltasten bewegen, mit Leertaste oder Eingabetaste ablegen, mit Escape abbrechen. Entf gibt ein aufgenommenes oder markiertes Element zurück.",
    "itemRole": "verschiebbares Element",
    "listAvailable": "Verfügbare Elemente",
    "listAnswer": {
      "$args": [
        "number"
      ],
      "$t": "Antwortliste {number}"
    },
    "listCell": {
      "$args": [
        "column",
        "row"
      ],
      "$t": "{column}, {row}"
    },
    "listColumn": {
      "$args": [
        "number"
      ],
      "$t": "Spalte {number}"
    },
    "listRow": {
      "$args": [
        "number"
      ],
      "$t": "Zeile {number}"
    },
    "grabbed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} aufgenommen, Position {position} von {count} in {list}."
    },
    "moved": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item}, Position {position} von {count} in {list}."
    },
    "dropped": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} abgelegt, Position {position} von {count} in {list}."
    },
    "cancelled": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Verschieben abgebrochen; {item} ist wieder in {list}."
    },
    "returned": {
      "$args": [
        "item"
      ],
      "$t": "{item} zu den verfügbaren Elementen zurückgelegt."
    },
    "removed": {
      "$args": [
        "item"
      ],
      "$t": "{item} aus der Antwort entfernt."
    },
    "copied": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Eine Kopie von {item} wurde zu {list} hinzugefügt."
    },
    "firstPosition": "Schon an erster Stelle.",
    "lastPosition": "Schon an letzter Stelle.",
    "noNeighbour": "In dieser Richtung gibt es keine Liste.",
    "cellTaken": "Dieser Platz ist belegt.",
    "listFull": {
      "$args": [
        "list"
      ],
      "$t": "In {list} ist kein Platz frei."
    },
    "nothingHere": "Hier gibt es nichts aufzunehmen.",
    "flip": "Zwischen senkrechter und waagerechter Anordnung wechseln",
    "layoutVertical": "Senkrechte Anordnung.",
    "layoutHorizontal": "Waagerechte Anordnung.",
    "clearAll": "Alle Elemente aus der Antwort entfernen",
    "clearedAll": "Alle Elemente aus der Antwort entfernt.",
    "bin": "Element hier ablegen, um es zu entfernen",
    "readonly": "Die Antwort ist gesperrt.",
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Antwort durch Ziehen und Ablegen: {name}"
    },
    "feedbackChanges": {
      "$args": [
        "n"
      ],
      "$t": "Zu ändernde Schritte: {n}."
    },
    "feedbackMissing": {
      "$args": [
        "keys"
      ],
      "$t": "Fehlende Schritte: {keys}."
    },
    "feedbackExtra": {
      "$args": [
        "keys"
      ],
      "$t": "Schritte, die nicht dazugehören: {keys}."
    },
    "feedbackMust": {
      "$args": [
        "before",
        "after"
      ],
      "$t": "{before} muss vor {after} stehen."
    },
    "feedbackPlaced": {
      "$args": [
        "right",
        "total"
      ],
      "$t": "Richtig platziert: {right} von {total}."
    },
    "flipLabel": "Anordnung wechseln",
    "emptyAnswer": "Tippen oder Schritte hierher ziehen",
    "emptyColumn": "Tippen oder Elemente hierher ziehen",
    "emptyCell": "Tippen oder hierher ziehen",
    "emptyAnswerDrag": "Schritte hierher ziehen",
    "emptyColumnDrag": "Elemente hierher ziehen",
    "emptyCellDrag": "Hierher ziehen",
    "availableHeaderTap": "Von hier antippen oder ziehen:",
    "emptyAnswerClick": "Schritte anklicken oder hierher ziehen",
    "emptyColumnClick": "Elemente anklicken oder hierher ziehen",
    "emptyCellClick": "Anklicken oder hierher ziehen",
    "availableHeaderClick": "Hier anklicken oder ziehen:",
    "selectedPool": {
      "$args": [
        "item"
      ],
      "$t": "{item} ausgewählt. Eine Spalte antippen, um es abzulegen."
    },
    "selectedPoolCell": {
      "$args": [
        "item"
      ],
      "$t": "{item} ausgewählt. Eine leere Zelle antippen, um es abzulegen."
    },
    "selectedPlaced": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} ausgewählt, Position {position} von {count} in {list}. Mit den Schaltflächen verschieben."
    },
    "selectedPlacedElsewhere": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} ausgewählt, Position {position} von {count} in {list}. Mit den Schaltflächen verschieben oder eine andere Spalte oder Zelle antippen."
    },
    "deselected": {
      "$args": [
        "item"
      ],
      "$t": "{item} ist nicht mehr ausgewählt."
    },
    "placed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} zu {list} hinzugefügt, Position {position} von {count}."
    },
    "moveUp": "Nach oben",
    "moveDown": "Nach unten",
    "moveBack": "Zurücklegen",
    "moveRemove": "Entfernen",
    "toolsLabel": {
      "$args": [
        "item"
      ],
      "$t": "{item} verschieben"
    },
    "placeIn": {
      "$args": [
        "list"
      ],
      "$t": "In {list} ablegen"
    }
  },
  "nb": {
    "usedHeader": "Bygg løsningen din her:",
    "availableHeader": "Dra herfra:",
    "instructions": "Slik flytter du et element med tastaturet: trykk mellomrom eller Enter for å løfte det, bruk piltastene for å flytte det, trykk mellomrom eller Enter for å slippe det og Escape for å avbryte. Delete legger et løftet eller valgt element tilbake.",
    "itemRole": "element som kan flyttes",
    "listAvailable": "Tilgjengelige elementer",
    "listAnswer": {
      "$args": [
        "number"
      ],
      "$t": "Svarliste {number}"
    },
    "listCell": {
      "$args": [
        "column",
        "row"
      ],
      "$t": "{column}, {row}"
    },
    "listColumn": {
      "$args": [
        "number"
      ],
      "$t": "Kolonne {number}"
    },
    "listRow": {
      "$args": [
        "number"
      ],
      "$t": "Rad {number}"
    },
    "grabbed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Løftet {item}, plass {position} av {count} i {list}."
    },
    "moved": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item}, plass {position} av {count} i {list}."
    },
    "dropped": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Slapp {item}, plass {position} av {count} i {list}."
    },
    "cancelled": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Flyttingen er avbrutt; {item} er tilbake i {list}."
    },
    "returned": {
      "$args": [
        "item"
      ],
      "$t": "{item} er lagt tilbake blant de tilgjengelige elementene."
    },
    "removed": {
      "$args": [
        "item"
      ],
      "$t": "{item} er fjernet fra svaret."
    },
    "copied": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "En kopi av {item} er lagt til i {list}."
    },
    "firstPosition": "Står allerede først.",
    "lastPosition": "Står allerede sist.",
    "noNeighbour": "Det er ingen liste i den retningen.",
    "cellTaken": "Den plassen er opptatt.",
    "listFull": {
      "$args": [
        "list"
      ],
      "$t": "Det er ingen ledig plass i {list}."
    },
    "nothingHere": "Det er ingenting å løfte her.",
    "flip": "Bytt mellom loddrett og vannrett oppsett",
    "layoutVertical": "Loddrett oppsett.",
    "layoutHorizontal": "Vannrett oppsett.",
    "clearAll": "Fjern alle elementer fra svaret",
    "clearedAll": "Alle elementer er fjernet fra svaret.",
    "bin": "Slipp et element her for å fjerne det",
    "readonly": "Svaret er låst.",
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Svar med dra og slipp: {name}"
    },
    "feedbackChanges": {
      "$args": [
        "n"
      ],
      "$t": "Steg som må endres: {n}."
    },
    "feedbackMissing": {
      "$args": [
        "keys"
      ],
      "$t": "Manglende steg: {keys}."
    },
    "feedbackExtra": {
      "$args": [
        "keys"
      ],
      "$t": "Steg som ikke hører med: {keys}."
    },
    "feedbackMust": {
      "$args": [
        "before",
        "after"
      ],
      "$t": "{before} må komme før {after}."
    },
    "feedbackPlaced": {
      "$args": [
        "right",
        "total"
      ],
      "$t": "Riktig plassert: {right} av {total}."
    },
    "flipLabel": "Bytt oppsett",
    "emptyAnswer": "Trykk eller dra steg hit",
    "emptyColumn": "Trykk eller dra elementer hit",
    "emptyCell": "Trykk eller dra hit",
    "emptyAnswerDrag": "Dra steg hit",
    "emptyColumnDrag": "Dra elementer hit",
    "emptyCellDrag": "Dra hit",
    "availableHeaderTap": "Trykk eller dra herfra:",
    "emptyAnswerClick": "Klikk eller dra steg hit",
    "emptyColumnClick": "Klikk eller dra elementer hit",
    "emptyCellClick": "Klikk eller dra hit",
    "availableHeaderClick": "Klikk eller dra herfra:",
    "selectedPool": {
      "$args": [
        "item"
      ],
      "$t": "{item} er valgt. Trykk på en kolonne for å plassere det."
    },
    "selectedPoolCell": {
      "$args": [
        "item"
      ],
      "$t": "{item} er valgt. Trykk på en tom celle for å plassere det."
    },
    "selectedPlaced": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} er valgt, plass {position} av {count} i {list}. Bruk knappene for å flytte det."
    },
    "selectedPlacedElsewhere": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} er valgt, plass {position} av {count} i {list}. Bruk knappene, eller trykk på en annen kolonne eller celle, for å flytte det."
    },
    "deselected": {
      "$args": [
        "item"
      ],
      "$t": "{item} er ikke lenger valgt."
    },
    "placed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} er lagt til i {list}, plass {position} av {count}."
    },
    "moveUp": "Flytt opp",
    "moveDown": "Flytt ned",
    "moveBack": "Legg tilbake",
    "moveRemove": "Fjern",
    "toolsLabel": {
      "$args": [
        "item"
      ],
      "$t": "Flytt {item}"
    },
    "placeIn": {
      "$args": [
        "list"
      ],
      "$t": "Plasser i {list}"
    }
  },
  "nn": {
    "usedHeader": "Bygg løysinga di her:",
    "availableHeader": "Dra herfrå:",
    "instructions": "Slik flyttar du eit element med tastaturet: trykk mellomrom eller Enter for å løfte det, bruk piltastane for å flytte det, trykk mellomrom eller Enter for å sleppe det og Escape for å avbryte. Delete legg eit løfta eller valt element tilbake.",
    "itemRole": "element som kan flyttast",
    "listAvailable": "Tilgjengelege element",
    "listAnswer": {
      "$args": [
        "number"
      ],
      "$t": "Svarliste {number}"
    },
    "listCell": {
      "$args": [
        "column",
        "row"
      ],
      "$t": "{column}, {row}"
    },
    "listColumn": {
      "$args": [
        "number"
      ],
      "$t": "Kolonne {number}"
    },
    "listRow": {
      "$args": [
        "number"
      ],
      "$t": "Rad {number}"
    },
    "grabbed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Løfta {item}, plass {position} av {count} i {list}."
    },
    "moved": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item}, plass {position} av {count} i {list}."
    },
    "dropped": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Sleppte {item}, plass {position} av {count} i {list}."
    },
    "cancelled": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Flyttinga er avbroten; {item} er tilbake i {list}."
    },
    "returned": {
      "$args": [
        "item"
      ],
      "$t": "{item} er lagt tilbake mellom dei tilgjengelege elementa."
    },
    "removed": {
      "$args": [
        "item"
      ],
      "$t": "{item} er fjerna frå svaret."
    },
    "copied": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Ein kopi av {item} er lagt til i {list}."
    },
    "firstPosition": "Står allereie først.",
    "lastPosition": "Står allereie sist.",
    "noNeighbour": "Det er inga liste i den retninga.",
    "cellTaken": "Den plassen er oppteken.",
    "listFull": {
      "$args": [
        "list"
      ],
      "$t": "Det er ingen ledig plass i {list}."
    },
    "nothingHere": "Det er ingenting å løfte her.",
    "flip": "Byt mellom loddrett og vassrett oppsett",
    "layoutVertical": "Loddrett oppsett.",
    "layoutHorizontal": "Vassrett oppsett.",
    "clearAll": "Fjern alle element frå svaret",
    "clearedAll": "Alle element er fjerna frå svaret.",
    "bin": "Slepp eit element her for å fjerne det",
    "readonly": "Svaret er låst.",
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Svar med dra og slepp: {name}"
    },
    "feedbackChanges": {
      "$args": [
        "n"
      ],
      "$t": "Steg som må endrast: {n}."
    },
    "feedbackMissing": {
      "$args": [
        "keys"
      ],
      "$t": "Manglande steg: {keys}."
    },
    "feedbackExtra": {
      "$args": [
        "keys"
      ],
      "$t": "Steg som ikkje høyrer med: {keys}."
    },
    "feedbackMust": {
      "$args": [
        "before",
        "after"
      ],
      "$t": "{before} må kome før {after}."
    },
    "feedbackPlaced": {
      "$args": [
        "right",
        "total"
      ],
      "$t": "Rett plassert: {right} av {total}."
    },
    "flipLabel": "Byt oppsett",
    "emptyAnswer": "Trykk eller dra steg hit",
    "emptyColumn": "Trykk eller dra element hit",
    "emptyCell": "Trykk eller dra hit",
    "emptyAnswerDrag": "Dra steg hit",
    "emptyColumnDrag": "Dra element hit",
    "emptyCellDrag": "Dra hit",
    "availableHeaderTap": "Trykk eller dra herfrå:",
    "emptyAnswerClick": "Klikk eller dra steg hit",
    "emptyColumnClick": "Klikk eller dra element hit",
    "emptyCellClick": "Klikk eller dra hit",
    "availableHeaderClick": "Klikk eller dra herfrå:",
    "selectedPool": {
      "$args": [
        "item"
      ],
      "$t": "{item} er valt. Trykk på ei kolonne for å plassere det."
    },
    "selectedPoolCell": {
      "$args": [
        "item"
      ],
      "$t": "{item} er valt. Trykk på ei tom celle for å plassere det."
    },
    "selectedPlaced": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} er valt, plass {position} av {count} i {list}. Bruk knappane for å flytte det."
    },
    "selectedPlacedElsewhere": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} er valt, plass {position} av {count} i {list}. Bruk knappane, eller trykk på ei anna kolonne eller celle, for å flytte det."
    },
    "deselected": {
      "$args": [
        "item"
      ],
      "$t": "{item} er ikkje lenger valt."
    },
    "placed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} er lagt til i {list}, plass {position} av {count}."
    },
    "moveUp": "Flytt opp",
    "moveDown": "Flytt ned",
    "moveBack": "Legg tilbake",
    "moveRemove": "Fjern",
    "toolsLabel": {
      "$args": [
        "item"
      ],
      "$t": "Flytt {item}"
    },
    "placeIn": {
      "$args": [
        "list"
      ],
      "$t": "Plasser i {list}"
    }
  }
}
/*END-JSON*/
);
