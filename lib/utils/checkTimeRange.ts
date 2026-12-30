export function checkTimeRange(start: Date, end: Date) {
    if (!(+end > +start && +end <= Date.now())) {
        return 'Revisa la duración. La hora de fin no puede estar en el futuro.'
    }
    return null
}
