import {
	STATUS_ERROR,
	STATUS_LOADING,
} from "@mapsight/core/lib/feature-sources/selectors";

import {
	VIEW_DESKTOP,
	VIEW_FULLSCREEN,
	VIEW_MAP_ONLY,
	VIEW_MOBILE,
	ZOOM_IN,
	ZOOM_OUT,
} from "../../config/constants/app";
import {STATUS_ACTIVE, STATUS_INACTIVE} from "../../config/constants/switcher";

/*  eslint quote-props: 0 */

const de: Record<string, string> = {
	// BottomSheet accessibility defaults.
	"ui.bottom-sheet.resize": "Höhe ändern",
	"ui.bottom-sheet.snap-value": "Position {position} von {count}",
	"ui.feature-selection-sheet.label": "Objektdetails",
	"ui.feature-selection-sheet.resize": "Höhe der Objektdetails ändern",
	"ui.feature-selection-sheet.snap-value": "{percent} % der Fensterhöhe",
	// UE: search status and previously missing shared labels.
	shareLink: "Link teilen",
	marker: "Markierung",
	"ui.search.result.loading": "Suche läuft …",
	"ui.search.result.count": "{count} Treffer",
	"ui.search.result.none": "Keine Treffer",
	"ui.search.result.selected": "{name} ausgewählt",

	open: "öffnen",
	close: "schließen",
	reset: "zurücksetzen",
	show: "anzeigen",
	from: "von",
	to: "bis",
	nextEntry: "Nächster Eintrag",
	prevEntry: "Vorheriger Eintrag",

	"ui.query-input.reset": "Suche zurücksetzen",

	"ui.feature-details.share-link.head": "Link teilen...",
	"ui.feature-details.share-link.place": "Link zum ausgewählten Ort:",
	"ui.feature-details.share-link.close": "Link-teilen-Dialog schließen",

	"ui.place-actions.nav": "Aktionen zum Ort",
	"ui.place-actions.share": "Teilen",
	"ui.place-actions.share.tooltip": "Diesen Ort teilen",
	"ui.place-actions.share.dialog": "Link teilen",
	"ui.place-actions.share.copy": "Link kopieren",
	"ui.place-actions.share.copied": "Kopiert",
	"ui.place-actions.share.close": "Teilen-Dialog schließen",
	"ui.place-actions.share.copy-success": "Link kopiert",
	"ui.place-actions.navigate": "Route",
	"ui.place-actions.navigate.tooltip":
		"Zu diesem Ort mit einer anderen App navigieren",
	"ui.place-actions.navigate.menu": "Navigation wählen",
	"ui.place-actions.navigate.geo": "Geräte-Karten-App",
	"ui.place-actions.navigate.google": "Google Maps",
	"ui.place-actions.navigate.apple": "Apple Karten",
	"ui.place-actions.show-on-map": "Auf der Karte zeigen",
	"ui.place-actions.show-on-map.tooltip": "Diesen Ort auf der Karte zeigen",
	"ui.place-actions.copy-coords": "Koordinaten kopieren",
	"ui.place-actions.copy-coords.tooltip": "Diese Koordinaten kopieren",
	"ui.place-actions.copy-coords.copied": "Kopiert",
	"ui.place-actions.copy-coords.copy-success": "Koordinaten kopiert",
	"ui.place-actions.website": "Website",
	"ui.place-actions.website.tooltip": "Website dieses Ortes öffnen",
	"ui.place-actions.call": "Anrufen",
	"ui.place-actions.call.tooltip": "Diesen Ort anrufen",
	"ui.place-actions.copy-failed":
		"Kopieren fehlgeschlagen. Bitte kopieren Sie den Text manuell.",

	"ui.feature-details.content-inner.error": "Fehler beim Laden der Details.",
	"ui.feature-details.content-inner.gotoPage": "Direkt zur Seite springen",
	"ui.feature-details.content-inner.loading": "Lade Details …",

	"ui.main-panel.list-toggle.open": "Liste öffnen",
	"ui.main-panel.list-toggle.close": "Liste schließen",

	"ui.feature-list.sorting.byDistance":
		"Meldungen nach Entfernung sortieren:",
	"ui.feature-list.sorting.choose": "Standort wählen ...",
	"ui.feature-list.sorting.own": "eigenen Standort verwenden",
	"ui.feature-list.sorting.announcements": "Meldungen sortieren …",
	"ui.feature-list.distance.fromGeolocation":
		"Entfernung zum eigenen Standort",
	"ui.feature-list.tag-switcher.announcements": "Nach Tags filtern …",
	"ui.tag-switcher.more": "Mehr",
	"ui.tag-switcher.less": "Weniger",

	"ui.feature-list.options.trigger": "Liste filtern und sortieren",
	"ui.feature-list.options.title": "Liste filtern und sortieren",
	"ui.feature-list.options.close": "Listenoptionen schließen",
	"ui.feature-list.options.sorting": "Sortierung",
	"ui.feature-list.options.location": "Standort",
	"ui.feature-list.options.filter": "Filter",
	"ui.feature-list.options.filterTrigger": "Liste filtern",
	"ui.feature-list.options.filterTitle": "Liste filtern",
	"ui.feature-list.options.reset": "Zurücksetzen",
	"ui.feature-list.options.entries": "Einträge",
	"ui.feature-list.options.filterActive": "Filter aktiv",

	"ui.feature-list.content.noListSelected": "keine Liste gewählt",
	"ui.feature-list.content.noEntries": "keine Einträge",
	"ui.feature-list.loading": "Liste wird geladen …",
	"ui.feature-list.error": "Liste konnte nicht geladen werden.",

	"ui.async-status.loading": "Wird geladen …",
	"ui.async-status.error": "Daten konnten nicht geladen werden.",
	"ui.async-status.retry": "Erneut versuchen",
	"ui.async-status.refreshing": "Aktualisiere …",
	"ui.async-status.paused": "Warte auf Netzwerk …",

	"ui.error-boundary.page": "Die Anwendung konnte nicht angezeigt werden.",
	"ui.error-boundary.region": "Dieser Bereich konnte nicht angezeigt werden.",
	"ui.error-boundary.overlay": "Dieses Steuerelement ist fehlgeschlagen.",
	"ui.error-boundary.retry": "Erneut versuchen",
	"ui.feature-details.content.title": "Bezeichnung",
	"ui.feature-details.content.description": "Bemerkung",

	"ui.feature-list.query-input.search": "Textsuche in Liste darunter",
	"ui.feature-list.query-input.placeholder": "In Liste suchen …",

	"ui.time-filter.span": "Vorschauzeitraum festlegen",
	"ui.time-filter.invalid-date":
		"Bitte geben Sie ein Datum wie 31.12.2026 ein.",
	"ui.time-filter.invalid-range":
		"Das Ende darf nicht vor dem Anfang liegen.",

	"ui.search.send": "Suchen",

	"ui.search.result.error": "Fehler beim Laden der Suchergebnisse",
	"ui.search.result.empty": "Keine Ergebnisse gefunden",

	"ui.search.query-input.label": "Straße oder Ort",
	"ui.search.query-input.placeholder": "Straße oder Ort ...",

	"ui.feature-selection-info.close": "Informationsdialog schließen",

	"ui.map-overlay.search.open": "Suche öffnen",
	"ui.map-overlay.search.close": "Suche schließen",
	"ui.map-overlay.search.modal.label": "Suchfunktion",
	"ui.map-overlay.search.modal.headline": "Suche",

	"ui.map-overlay.logo.copyright": "Erstellt mit Mapsight",

	// time of loading: when the data was measured or edited is not known
	"ui.map-overlay.data-age.loaded": "Daten geladen: {time}",
	"ui.map-overlay.data-age.stale": "Daten sind möglicherweise veraltet",

	"ui.region-selector.label": "Gebiet auf Karte zentrieren …",

	"ui.map-overlay.info.modal.label": "Quellenangaben und Informationen",
	"ui.map-overlay.info.modal.headline": "Quellenangaben und Informationen",
	"ui.map-overlay.info.closeSources":
		"Quellenangaben und Informationen schließen",
	"ui.map-overlay.info.legend": "Legende",
	"ui.map-overlay.info.closeLegend": "Legende schließen",
	"ui.map-overlay.info.open":
		"Quellenangaben und weitere Informationen öffnen",

	"ui.map-overlay.layer-switcher.modal.label": "Ebenenauswahl",
	"ui.map-overlay.layer-switcher.layers": "Ebenen",
	"ui.map-overlay.layer-switcher.closeLayers": "Ebenenauswahl schließen",
	"ui.map-overlay.layer-switcher.openLayers": "Ebenenauswahl öffnen",
	"ui.layer-switcher.baseLayers": "Basiskarte",
	"ui.layer-switcher.overlayLayers": "Datenebenen",
	"ui.layer-switcher.expandGroup": "Gruppe ausklappen",
	"ui.layer-switcher.collapseGroup": "Gruppe einklappen",
	"ui.layer-switcher.cannotDeselectBaseLayer":
		"Eine Basiskarte muss ausgewählt bleiben.",

	// HOWTO: wrap the metadata one base layer of the project with something like
	// 		withLegend(_metadata, `<article><h1>${translate('ui.map.usage.heading')}</h1>${translate('ui.map.usage.html')}</article>`)
	// change 'ui.map-overlay.info.legend' according to the use case, ie. set it to "Tastaturbedienung" if there are no other legends, or to "Legende und Tastaturbedienung" if there are such further legends
	// additinally adapt 'ui.map-overlay.info.open'
	"ui.map.usage.heading": "Tastaturbedienung der Karte",
	"ui.map.usage.html":
		'<dl class="ms3-map-usage">' +
		'<dt><kbd><span aria-hidden="true">→</span><span class="ms3-visuallyhidden">Cursor rechts</span></kbd></dt><dd>nach rechts verschieben</dd>' +
		'<dt><kbd><span aria-hidden="true">←</span><span class="ms3-visuallyhidden">Cursor links</span></kbd></dt><dd>nach links verschieben</dd>' +
		'<dt><kbd><span aria-hidden="true">↓</span><span class="ms3-visuallyhidden">Cursor runter</span></kbd></dt><dd>nach unten verschieben</dd>' +
		'<dt><kbd><span aria-hidden="true">↑</span><span class="ms3-visuallyhidden">Cursor hoch</span></kbd></dt><dd>nach oben verschieben</dd>' +
		"<dt><kbd>+</kbd></dt><dd>hineinzoomen</dd>" +
		"<dt><kbd>-</kbd></dt><dd>herauszoomen</dd>" +
		"<dt><kbd>Shift+F10</kbd></dt><dd>Menü am Kartenmittelpunkt öffnen</dd>" +
		"</dl>",
	"ui.map.visuallyhidden":
		"Dieser Bereich der Webseite zeigt eine Landkarte.",
	"ui.point-input.instructions":
		"In der fokussierten Karte verschieben die Pfeiltasten die Karte, + und − ändern den Maßstab. Das Fadenkreuz markiert die Kartenmitte. Mit Eingabe- oder Leertaste oder der Schaltfläche „Punkt am Fadenkreuz setzen“ setzen Sie den Punkt dorthin. Erneutes Setzen ersetzt ihn.",
	"ui.point-input.confirm": "Punkt am Fadenkreuz setzen",
	"ui.point-input.help": "Tastaturhilfe",
	"ui.point-input.close-help": "Tastaturhilfe schließen",
	"ui.point-input.position": "Fadenkreuz (Breitengrad, Längengrad):",
	"ui.point-input.confirmed": "Punkt gesetzt (Breitengrad, Längengrad):",
	"ui.map.label": "Interaktive Karte",
	"ui.map.roledescription": "Karte",

	"ui.wrapper.overlay.fullscreen": "Karte im Vollbild",
	"ui.wrapper.overlay.mapOnly": "Karte",
	"ui.wrapper.overlay.escape": "Escape beendet diese Ansicht",

	[`ui.view-toggle-button.ariaLabel${VIEW_MAP_ONLY}`]: "Zur Karte wechseln",
	[`ui.view-toggle-button.ariaLabel${VIEW_FULLSCREEN}`]:
		"Zum Vollbild wechseln",
	[`ui.view-toggle-button.ariaLabel${VIEW_DESKTOP}`]: "Vollbild schließen",
	[`ui.view-toggle-button.ariaLabel${VIEW_MOBILE}`]: "Zur Liste wechseln",

	[`ui.view-toggle-button.label${VIEW_MAP_ONLY}`]: "Karte",
	[`ui.view-toggle-button.label${VIEW_FULLSCREEN}`]: "Vollbild",
	[`ui.view-toggle-button.label${VIEW_DESKTOP}`]: "Vollbild",
	[`ui.view-toggle-button.label${VIEW_MOBILE}`]: "Liste",

	[`ui.zoom-button.ariaLabel${ZOOM_OUT}`]: "Karte verkleinern",
	[`ui.zoom-button.ariaLabel${ZOOM_IN}`]: "Karte vergrößern",
	[`ui.zoom-button.label${ZOOM_OUT}`]: "Verkleinern",
	[`ui.zoom-button.label${ZOOM_IN}`]: "Vergrößern",

	[`ui.switcher.entry.label${STATUS_ERROR}`]: "Fehler beim Laden",
	[`ui.switcher.entry.label${STATUS_LOADING}`]: "Lädt",
	[`ui.switcher.entry.label${STATUS_ACTIVE}`]: "Aktiv",
	[`ui.switcher.entry.label${STATUS_INACTIVE}`]: "Inaktiv",

	"ui.user-geo-location-button.label": "Zum eigenen Standort springen",
	"ui.user-geo-location-button.ariaLabel": "Zum eigenen Standort springen",
	"ui.user-geo-location-button.requesting": "Standort wird ermittelt …",
	"ui.user-geo-location-button.error":
		"Standort konnte nicht ermittelt werden.",
	"ui.user-geolocation.error.permissionDenied":
		"Der Standortzugriff ist in den Browser- oder Geräteeinstellungen blockiert.",
	"ui.user-geolocation.error.unavailable":
		"Ihr Standort ist derzeit nicht verfügbar.",
	"ui.user-geolocation.error.timeout":
		"Die Standortbestimmung hat zu lange gedauert. Bitte versuchen Sie es erneut.",
	"ui.user-geolocation.error.unsupported":
		"Dieser Browser kann Ihren Standort nicht bestimmen.",

	// List chrome accessibility.
	"ui.pagination.label": "Seitennavigation",
	"ui.pagination.jumpForward": "Mehrere Seiten vorwärts blättern",
	"ui.pagination.jumpBackward": "Mehrere Seiten zurück blättern",
	"ui.pagination.status": "Seite {n} von {total}",
	"ui.feature-list.filter.status": "{n} von {total} Einträgen",
	"ui.feature-list.filter.empty": "Keine Einträge",
	"ui.feature-list.filter.reset": "Filter zurücksetzen",
	"ui.feature-list.filter.reset-status": "Filter zurückgesetzt",
	"ui.feature-list.cycling.status": "Station {n} von {total}: {name}",

	"ui.pagination.nextPage": ">",
	"ui.pagination.prevPage": "<",
	"ui.pagination.nextPageLabel": "Zur nächsten Seite blättern",
	"ui.pagination.prevPageLabel": "Zur vorherigen Seite blättern",
	"ui.pagination.goToSelectedPageLabel": "Sie sind aktuell auf Seite {page}",
	"ui.pagination.goToPageLabel": "Zur Seite {page} blättern",

	"ui.map-point.menu": "Kartenpunkt",
	"ui.map-point.mark": "Diesen Punkt markieren",
	"ui.map-point.copy-coords": "Koordinaten kopieren",
	"ui.map-point.directions": "Route",
	"ui.map-point.from-here": "Von hier…",
	"ui.map-point.to-here": "Nach hier…",
	"ui.map-point.marked": "Stecknadel gesetzt",
	"ui.map-point.geocoded": "Nächste Adresse: {name}",
	"ui.map-point.copied": "Koordinaten kopiert",

	"ui.share-view.title": "Diese Ansicht teilen",

	"ui.share-position-link.title": "Ort teilen",
	"ui.share-position-link.shareTitle": "Ort auf der Karte",
	"ui.share-position-link.shareButtonLabel": "Link teilen",
	"ui.share-position-link.instructions":
		"Teilen Sie die Kartenmitte oder klicken Sie auf die Karte, um einen Ort festzulegen.",
	"ui.share-position-link.instructions-marked":
		"Klicken Sie erneut auf die Karte, um den Ort zu ändern.",
	"ui.share-position-link.link-center": "Link zur Kartenmitte",
	"ui.share-position-link.link-marked": "Link zum markierten Ort",
	"ui.share-position-link.remove-marker": "Markierung entfernen",
	"ui.share-position-link.keyboard.select":
		"Ort in der Kartenmitte festlegen",
	"ui.share-position-link.keyboard.remove": "Markierung entfernen",

	"ui.tool-overlay.keyboard-help": "Tastaturbedienung",
	"ui.tool-overlay.keyboard-help.focus": "Bei fokussierter Karte:",
	"ui.skip-links.map": "Zur Karte springen",
	"ui.skip-links.list": "Zur Liste springen",
	"ui.skip-links.search": "Zur Suche springen",
	"ui.tool-overlay.to-map": "Zur Karte springen",
	"ui.tool-overlay.back-to-tool": "Zurück zu „{name}“",
	"ui.tool-overlay.keyboard.pan": "Karte verschieben",
	"ui.keys.space": "Leertaste",
	"ui.keys.enter": "Eingabe",
	"ui.keys.backspace": "Rücktaste",
	"ui.keys.arrows": "Pfeiltasten",

	"ui.link-share.input": "Link zum Teilen",

	"ui.measure-distance.finish": "Fertig",
	"ui.measure-distance.keyboard.add": "Punkt in der Kartenmitte setzen",
	"ui.measure-distance.keyboard.finish": "Strecke beenden (ab zwei Punkten)",
	"ui.measure-distance.keyboard.remove": "Letzten Punkt entfernen",

	"ui.spatial-navigation.title": "Nach Richtung erkunden",
	"ui.spatial-navigation.hint":
		"Pfeiltasten springen zur nächsten sichtbaren Station in dieser Richtung. Eingabe öffnet ihre Details. Pos1 springt zu der Station, die der Kartenmitte am nächsten ist, Bild ab wechselt zwischen Stationen am selben Ort.",
	"ui.spatial-navigation.current": "Aktuelle Station: {name}",
	"ui.spatial-navigation.current.none": "Noch keine Station gewählt",
	"ui.spatial-navigation.current.hidden":
		"{name} ist ausgeblendet. Es geht von ihrer letzten Position aus weiter.",
	"ui.spatial-navigation.count.one": "1 sichtbare Station",
	"ui.spatial-navigation.count.other": "{count} sichtbare Stationen",
	"ui.spatial-navigation.stack": "{index} von {size} an diesem Ort",
	"ui.spatial-navigation.start":
		"Bei der Station beginnen, die der Kartenmitte am nächsten ist",
	"ui.spatial-navigation.nearest": "Nächstgelegene Station",
	"ui.spatial-navigation.next-in-stack": "Nächste Station an diesem Ort",
	"ui.spatial-navigation.move": "Nach {direction}",
	"ui.spatial-navigation.move.rotated": "Nach {screen} (Richtung {compass})",
	"ui.spatial-navigation.direction.on-screen":
		"{compass} (auf dem Bildschirm {screen})",
	"ui.spatial-navigation.screen.up": "oben",
	"ui.spatial-navigation.screen.right": "rechts",
	"ui.spatial-navigation.screen.down": "unten",
	"ui.spatial-navigation.screen.left": "links",
	"ui.spatial-navigation.compass.north": "Norden",
	"ui.spatial-navigation.compass.north-east": "Nordosten",
	"ui.spatial-navigation.compass.east": "Osten",
	"ui.spatial-navigation.compass.south-east": "Südosten",
	"ui.spatial-navigation.compass.south": "Süden",
	"ui.spatial-navigation.compass.south-west": "Südwesten",
	"ui.spatial-navigation.compass.west": "Westen",
	"ui.spatial-navigation.compass.north-west": "Nordwesten",
	"ui.spatial-navigation.origin.last-position":
		"der letzten Position von {name}",
	"ui.spatial-navigation.origin.view-center": "der Kartenmitte",
	"ui.spatial-navigation.announce.moved":
		"{name}: {distance}Richtung {direction} von {origin} aus",
	"ui.spatial-navigation.announce.nearest":
		"{name}: nächstgelegene sichtbare Station, {distance}Richtung {direction} von {origin} aus",
	"ui.spatial-navigation.announce.nearest-here":
		"{name}: nächstgelegene sichtbare Station, bei {origin}",
	"ui.spatial-navigation.announce.empty":
		"Keine sichtbare Station Richtung {direction} von {origin} aus. Andere Richtung versuchen.",
	"ui.spatial-navigation.announce.cycled": "{name}",
	"ui.spatial-navigation.announce.single":
		"{name} ist die einzige Station an diesem Ort.",
	"ui.spatial-navigation.announce.none-visible":
		"Im Kartenausschnitt sind keine Stationen sichtbar. Karte verschieben, herauszoomen oder Filter ändern.",
	"ui.spatial-navigation.announce.hidden":
		"{name} ist nicht mehr sichtbar. Pfeiltasten gehen von ihrer letzten Position aus weiter, Pos1 beginnt wieder in der Kartenmitte.",
	"ui.spatial-navigation.announce.not-ready":
		"Die Karte ist noch nicht bereit.",
	"ui.spatial-navigation.announce.stack-hint":
		"{stack}, Bild ab für die nächste",
};

export default de;
