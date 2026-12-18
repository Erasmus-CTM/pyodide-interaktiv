/* CTM Assessment message catalogue: equiv. Edit the JSON only (scripts/check-locales.py).
 * The texts of the shared equivalence reasoning input (ui/ctm-equiv-input.js): the labels of the lines and the buttons, the keyboard
 * instructions, the live announcements and the words that replace the markers of STACK's TeX (!OR!, !AND!, !LET!, ...). The widget
 * reads them with CTMLocales.table("equiv", lang). */
CTMLocales.add("equiv",
/*BEGIN-JSON*/
{
  "$languages": [
    "en",
    "de",
    "nb",
    "nn"
  ],
  "en": {
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Equivalence reasoning answer: {name}"
    },
    "instructions": "Write one step of your argument on each line. Enter starts a new line, Shift+Enter starts a new line with a copy of this one, and Backspace on an empty line removes it. The lines are checked when you press the button that checks or validates your answer.",
    "lineLabel": {
      "$args": [
        "n",
        "count"
      ],
      "$t": "Line {n} of {count}"
    },
    "addLine": "Add a line",
    "copyLine": {
      "$args": [
        "n"
      ],
      "$t": "New line with a copy of line {n}"
    },
    "removeLine": {
      "$args": [
        "n"
      ],
      "$t": "Remove line {n}"
    },
    "copyShort": "Copy",
    "removeShort": "Remove",
    "stateValid": "valid",
    "stateInvalid": "not valid",
    "stateComment": "comment",
    "stateStepWrong": "valid, but this step does not follow from the line before",
    "blank": "Nothing is written yet.",
    "allValid": {
      "$args": [
        "count"
      ],
      "$plural": "count",
      "one": "The line is valid.",
      "other": "All {count} lines are valid."
    },
    "someInvalid": {
      "$args": [
        "n",
        "message"
      ],
      "$t": "Line {n} is not valid: {message}"
    },
    "someInvalidPlain": {
      "$args": [
        "n"
      ],
      "$t": "Line {n} is not valid."
    },
    "answerInvalid": "The answer is not valid.",
    "answerError": "The answer could not be checked.",
    "added": {
      "$args": [
        "n"
      ],
      "$t": "Line {n} added."
    },
    "copied": {
      "$args": [
        "n",
        "from"
      ],
      "$t": "Line {n} added, a copy of line {from}."
    },
    "removed": {
      "$args": [
        "n"
      ],
      "$t": "Line {n} removed."
    },
    "lastLine": "The last line cannot be removed.",
    "tooManyLines": {
      "$args": [
        "max"
      ],
      "$t": "No more than {max} lines can be added."
    },
    "pasteTooLong": {
      "$args": ["max"],
      "$t": "Nothing was pasted. Each line can have up to {max} characters."
    },
    "readonly": "The answer is locked.",
    "pasted": {
      "$args": [
        "count"
      ],
      "$t": "{count} lines pasted."
    },
    "wholeAnswer": "About the whole answer:",
    "tagAND": "and",
    "tagOR": "or",
    "tagNOT": "not",
    "tagNAND": "nand",
    "tagNOR": "nor",
    "tagXOR": "xor",
    "tagXNOR": "xnor",
    "tagIMPLIES": "implies",
    "tagLET": "Let",
    "tagSAMEROOTS": "(Same roots)",
    "tagANDOR": "and/or confusion!",
    "tagMISSINGVAR": "Missing assignments",
    "tagASSUMEPOSVARS": "Assume +ve vars",
    "tagASSUMEPOSREALVARS": "Assume +ve real vars",
    "argumentTitle": "Your argument, line by line",
    "checkLoading": "Loading the equivalence checker…",
    "checkInvalid": "Some lines could not be read. Correct the marked lines and check again.",
    "checkRuntime": "The equivalence checker could not run. Reload the page and try again.",
    "checkAuthor": "The model answer of this exercise could not be read. Tell the teacher.",
    "equivMissing": "The equivalence reasoning input could not load. Update CTM Assessment.",
    "checkSteps": "Some steps do not follow from the line before them.",
    "checkLast": "The argument does not end with the result that the exercise asks for, in the form the exercise expects. The order of terms and factors does not matter, but 0.5 is not 1/2 and 2^(1/2) is not sqrt(2).",
    "checkTooLarge": "This line is too large to check. Make it shorter or simpler, and check again.",
    "checkUngraded": "This argument could not be graded. Check each line again.",
    "checkShort": "An argument needs at least two lines: the expression you start from, and the result, with your steps between them.",
    "checkRepeat": "A line that only repeats a line before it (in another order, or with the sides turned) does not count as a step. Add the steps that lead from the first line to the result.",
    "checkStart": "The argument starts with the result that the exercise asks for. Start from the expression you are given, and end with the result."
  },
  "de": {
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Antwort durch Äquivalenzumformungen: {name}"
    },
    "instructions": "Schreibe in jede Zeile einen Schritt deiner Argumentation. Mit der Eingabetaste beginnst du eine neue Zeile, mit Umschalt+Eingabe eine neue Zeile mit einer Kopie dieser Zeile, und die Rücktaste in einer leeren Zeile entfernt sie. Die Zeilen werden geprüft, wenn du auf die Schaltfläche zum Prüfen oder Validieren deiner Antwort drückst.",
    "lineLabel": {
      "$args": [
        "n",
        "count"
      ],
      "$t": "Zeile {n} von {count}"
    },
    "addLine": "Zeile hinzufügen",
    "copyLine": {
      "$args": [
        "n"
      ],
      "$t": "Neue Zeile mit einer Kopie von Zeile {n}"
    },
    "removeLine": {
      "$args": [
        "n"
      ],
      "$t": "Zeile {n} entfernen"
    },
    "copyShort": "Kopieren",
    "removeShort": "Entfernen",
    "stateValid": "gültig",
    "stateInvalid": "nicht gültig",
    "stateComment": "Kommentar",
    "stateStepWrong": "gültig, aber dieser Schritt folgt nicht aus der Zeile davor",
    "blank": "Es ist noch nichts geschrieben.",
    "allValid": {
      "$args": [
        "count"
      ],
      "$plural": "count",
      "one": "Die Zeile ist gültig.",
      "other": "Alle {count} Zeilen sind gültig."
    },
    "someInvalid": {
      "$args": [
        "n",
        "message"
      ],
      "$t": "Zeile {n} ist nicht gültig: {message}"
    },
    "someInvalidPlain": {
      "$args": [
        "n"
      ],
      "$t": "Zeile {n} ist nicht gültig."
    },
    "answerInvalid": "Die Antwort ist nicht gültig.",
    "answerError": "Die Antwort konnte nicht geprüft werden.",
    "added": {
      "$args": [
        "n"
      ],
      "$t": "Zeile {n} hinzugefügt."
    },
    "copied": {
      "$args": [
        "n",
        "from"
      ],
      "$t": "Zeile {n} hinzugefügt, eine Kopie von Zeile {from}."
    },
    "removed": {
      "$args": [
        "n"
      ],
      "$t": "Zeile {n} entfernt."
    },
    "lastLine": "Die letzte Zeile kann nicht entfernt werden.",
    "tooManyLines": {
      "$args": [
        "max"
      ],
      "$t": "Es können höchstens {max} Zeilen hinzugefügt werden."
    },
    "pasteTooLong": {
      "$args": ["max"],
      "$t": "Es wurde nichts eingefügt. Jede Zeile darf höchstens {max} Zeichen enthalten."
    },
    "readonly": "Die Antwort ist gesperrt.",
    "pasted": {
      "$args": [
        "count"
      ],
      "$t": "{count} Zeilen eingefügt."
    },
    "wholeAnswer": "Zur ganzen Antwort:",
    "tagAND": "und",
    "tagOR": "oder",
    "tagNOT": "nicht",
    "tagNAND": "nand",
    "tagNOR": "nor",
    "tagXOR": "xor",
    "tagXNOR": "xnor",
    "tagIMPLIES": "impliziert",
    "tagLET": "Sei",
    "tagSAMEROOTS": "(gleiche Nullstellen)",
    "tagANDOR": "und/oder verwechselt!",
    "tagMISSINGVAR": "Fehlende Zuweisungen",
    "tagASSUMEPOSVARS": "Positive Variablen angenommen",
    "tagASSUMEPOSREALVARS": "Positive reelle Variablen angenommen",
    "argumentTitle": "Dein Argument, Zeile für Zeile",
    "checkLoading": "Der Äquivalenzprüfer wird geladen…",
    "checkInvalid": "Einige Zeilen konnten nicht gelesen werden. Korrigiere die markierten Zeilen und prüfe erneut.",
    "checkRuntime": "Der Äquivalenzprüfer konnte nicht laufen. Lade die Seite neu und versuche es erneut.",
    "checkAuthor": "Die Musterlösung dieser Aufgabe konnte nicht gelesen werden. Sag der Lehrkraft Bescheid.",
    "equivMissing": "Die Eingabe für Äquivalenzumformungen konnte nicht geladen werden. Aktualisiere CTM Assessment.",
    "checkSteps": "Einige Schritte folgen nicht aus der Zeile davor.",
    "checkLast": "Das Argument endet nicht mit dem Ergebnis, das die Aufgabe verlangt, in der erwarteten Form. Die Reihenfolge von Termen und Faktoren spielt keine Rolle, aber 0.5 ist nicht 1/2 und 2^(1/2) ist nicht sqrt(2).",
    "checkTooLarge": "Diese Zeile ist zu groß zum Prüfen. Mach sie kürzer oder einfacher und prüfe erneut.",
    "checkUngraded": "Dieses Argument konnte nicht bewertet werden. Prüfe jede Zeile noch einmal.",
    "checkShort": "Ein Argument braucht mindestens zwei Zeilen: den Ausdruck, von dem du ausgehst, und das Ergebnis, mit deinen Schritten dazwischen.",
    "checkRepeat": "Eine Zeile, die nur eine frühere Zeile wiederholt (in anderer Reihenfolge oder mit vertauschten Seiten), zählt nicht als Schritt. Füge die Schritte hinzu, die von der ersten Zeile zum Ergebnis führen.",
    "checkStart": "Das Argument beginnt mit dem Ergebnis, das die Aufgabe verlangt. Beginne mit dem gegebenen Ausdruck und ende mit dem Ergebnis."
  },
  "nb": {
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Svar med ekvivalensresonnement: {name}"
    },
    "instructions": "Skriv ett steg i resonnementet ditt på hver linje. Enter starter en ny linje, Skift+Enter starter en ny linje med en kopi av denne, og Tilbake på en tom linje fjerner den. Linjene sjekkes når du trykker på knappen som sjekker eller validerer svaret ditt.",
    "lineLabel": {
      "$args": [
        "n",
        "count"
      ],
      "$t": "Linje {n} av {count}"
    },
    "addLine": "Legg til linje",
    "copyLine": {
      "$args": [
        "n"
      ],
      "$t": "Ny linje med kopi av linje {n}"
    },
    "removeLine": {
      "$args": [
        "n"
      ],
      "$t": "Fjern linje {n}"
    },
    "copyShort": "Kopier",
    "removeShort": "Fjern",
    "stateValid": "gyldig",
    "stateInvalid": "ikke gyldig",
    "stateComment": "kommentar",
    "stateStepWrong": "gyldig, men dette steget følger ikke av linjen før",
    "blank": "Ingenting er skrevet ennå.",
    "allValid": {
      "$args": [
        "count"
      ],
      "$plural": "count",
      "one": "Linjen er gyldig.",
      "other": "Alle {count} linjene er gyldige."
    },
    "someInvalid": {
      "$args": [
        "n",
        "message"
      ],
      "$t": "Linje {n} er ikke gyldig: {message}"
    },
    "someInvalidPlain": {
      "$args": [
        "n"
      ],
      "$t": "Linje {n} er ikke gyldig."
    },
    "answerInvalid": "Svaret er ikke gyldig.",
    "answerError": "Svaret kunne ikke sjekkes.",
    "added": {
      "$args": [
        "n"
      ],
      "$t": "Linje {n} lagt til."
    },
    "copied": {
      "$args": [
        "n",
        "from"
      ],
      "$t": "Linje {n} lagt til, en kopi av linje {from}."
    },
    "removed": {
      "$args": [
        "n"
      ],
      "$t": "Linje {n} fjernet."
    },
    "lastLine": "Den siste linjen kan ikke fjernes.",
    "tooManyLines": {
      "$args": [
        "max"
      ],
      "$t": "Du kan ikke legge til flere enn {max} linjer."
    },
    "pasteTooLong": {
      "$args": ["max"],
      "$t": "Ingenting ble limt inn. Hver linje kan ha opptil {max} tegn."
    },
    "readonly": "Svaret er låst.",
    "pasted": {
      "$args": [
        "count"
      ],
      "$t": "{count} linjer limt inn."
    },
    "wholeAnswer": "Om hele svaret:",
    "tagAND": "og",
    "tagOR": "eller",
    "tagNOT": "ikke",
    "tagNAND": "nand",
    "tagNOR": "nor",
    "tagXOR": "xor",
    "tagXNOR": "xnor",
    "tagIMPLIES": "medfører",
    "tagLET": "La",
    "tagSAMEROOTS": "(samme røtter)",
    "tagANDOR": "og/eller-forveksling!",
    "tagMISSINGVAR": "Manglende tilordninger",
    "tagASSUMEPOSVARS": "Antar positive variabler",
    "tagASSUMEPOSREALVARS": "Antar positive reelle variabler",
    "argumentTitle": "Argumentet ditt, linje for linje",
    "checkLoading": "Laster ekvivalenssjekken…",
    "checkInvalid": "Noen linjer kunne ikke leses. Rett de markerte linjene og sjekk på nytt.",
    "checkRuntime": "Ekvivalenssjekken kunne ikke kjøre. Last siden på nytt og prøv igjen.",
    "checkAuthor": "Fasiten til denne oppgaven kunne ikke leses. Si fra til læreren.",
    "equivMissing": "Feltet for ekvivalensresonnement kunne ikke lastes. Oppdater CTM Assessment.",
    "checkSteps": "Noen steg følger ikke av linjen foran.",
    "checkLast": "Argumentet slutter ikke med resultatet oppgaven ber om, i den formen oppgaven venter. Rekkefølgen på ledd og faktorer spiller ingen rolle, men 0.5 er ikke 1/2 og 2^(1/2) er ikke sqrt(2).",
    "checkTooLarge": "Denne linjen er for stor til å sjekkes. Gjør den kortere eller enklere og sjekk på nytt.",
    "checkUngraded": "Dette argumentet kunne ikke vurderes. Sjekk hver linje på nytt.",
    "checkShort": "Et argument trenger minst to linjer: uttrykket du starter med og resultatet, med stegene dine imellom.",
    "checkRepeat": "En linje som bare gjentar en tidligere linje (i en annen rekkefølge eller med sidene byttet) teller ikke som et steg. Legg til stegene som fører fra første linje til resultatet.",
    "checkStart": "Argumentet starter med resultatet oppgaven ber om. Start med uttrykket du får oppgitt, og avslutt med resultatet."
  },
  "nn": {
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Svar med ekvivalensresonnement: {name}"
    },
    "instructions": "Skriv eitt steg i resonnementet ditt på kvar linje. Enter startar ei ny linje, Skift+Enter startar ei ny linje med ein kopi av denne, og Tilbake på ei tom linje fjernar henne. Linjene blir sjekka når du trykkjer på knappen som sjekkar eller validerer svaret ditt.",
    "lineLabel": {
      "$args": [
        "n",
        "count"
      ],
      "$t": "Linje {n} av {count}"
    },
    "addLine": "Legg til linje",
    "copyLine": {
      "$args": [
        "n"
      ],
      "$t": "Ny linje med kopi av linje {n}"
    },
    "removeLine": {
      "$args": [
        "n"
      ],
      "$t": "Fjern linje {n}"
    },
    "copyShort": "Kopier",
    "removeShort": "Fjern",
    "stateValid": "gyldig",
    "stateInvalid": "ikkje gyldig",
    "stateComment": "kommentar",
    "stateStepWrong": "gyldig, men dette steget følgjer ikkje av linja før",
    "blank": "Ingenting er skrive enno.",
    "allValid": {
      "$args": [
        "count"
      ],
      "$plural": "count",
      "one": "Linja er gyldig.",
      "other": "Alle {count} linjene er gyldige."
    },
    "someInvalid": {
      "$args": [
        "n",
        "message"
      ],
      "$t": "Linje {n} er ikkje gyldig: {message}"
    },
    "someInvalidPlain": {
      "$args": [
        "n"
      ],
      "$t": "Linje {n} er ikkje gyldig."
    },
    "answerInvalid": "Svaret er ikkje gyldig.",
    "answerError": "Svaret kunne ikkje sjekkast.",
    "added": {
      "$args": [
        "n"
      ],
      "$t": "Linje {n} lagt til."
    },
    "copied": {
      "$args": [
        "n",
        "from"
      ],
      "$t": "Linje {n} lagt til, ein kopi av linje {from}."
    },
    "removed": {
      "$args": [
        "n"
      ],
      "$t": "Linje {n} fjerna."
    },
    "lastLine": "Den siste linja kan ikkje fjernast.",
    "tooManyLines": {
      "$args": [
        "max"
      ],
      "$t": "Du kan ikkje leggje til fleire enn {max} linjer."
    },
    "pasteTooLong": {
      "$args": ["max"],
      "$t": "Ingenting vart limt inn. Kvar linje kan ha opptil {max} teikn."
    },
    "readonly": "Svaret er låst.",
    "pasted": {
      "$args": [
        "count"
      ],
      "$t": "{count} linjer limt inn."
    },
    "wholeAnswer": "Om heile svaret:",
    "tagAND": "og",
    "tagOR": "eller",
    "tagNOT": "ikkje",
    "tagNAND": "nand",
    "tagNOR": "nor",
    "tagXOR": "xor",
    "tagXNOR": "xnor",
    "tagIMPLIES": "medfører",
    "tagLET": "La",
    "tagSAMEROOTS": "(same røter)",
    "tagANDOR": "og/eller-forveksling!",
    "tagMISSINGVAR": "Manglande tilordningar",
    "tagASSUMEPOSVARS": "Gjer ut frå positive variablar",
    "tagASSUMEPOSREALVARS": "Gjer ut frå positive reelle variablar",
    "argumentTitle": "Argumentet ditt, line for line",
    "checkLoading": "Lastar ekvivalenssjekken…",
    "checkInvalid": "Nokre liner kunne ikkje lesast. Rett dei markerte linene og sjekk på nytt.",
    "checkRuntime": "Ekvivalenssjekken kunne ikkje køyre. Last sida på nytt og prøv igjen.",
    "checkAuthor": "Fasiten til denne oppgåva kunne ikkje lesast. Sei frå til læraren.",
    "equivMissing": "Feltet for ekvivalensresonnement kunne ikkje lastast. Oppdater CTM Assessment.",
    "checkSteps": "Nokre steg følgjer ikkje av linja framføre.",
    "checkLast": "Argumentet sluttar ikkje med resultatet oppgåva ber om, i den forma oppgåva ventar. Rekkjefølgja på ledd og faktorar speler inga rolle, men 0.5 er ikkje 1/2 og 2^(1/2) er ikkje sqrt(2).",
    "checkTooLarge": "Denne linja er for stor til å sjekkast. Gjer ho kortare eller enklare og sjekk på nytt.",
    "checkUngraded": "Dette argumentet kunne ikkje vurderast. Sjekk kvar linje på nytt.",
    "checkShort": "Eit argument treng minst to linjer: uttrykket du startar med og resultatet, med stega dine imellom.",
    "checkRepeat": "Ei linje som berre gjentek ei tidlegare linje (i ein annan rekkjefølgje eller med sidene bytte) tel ikkje som eit steg. Legg til stega som fører frå første linje til resultatet.",
    "checkStart": "Argumentet startar med resultatet oppgåva ber om. Start med uttrykket du får oppgjeve, og avslutt med resultatet."
  }
}
/*END-JSON*/
);
