/**
 * Error with an HTTP status code, thrown by services and turned into a JSON
 * response by the controller that called them.
 */
class ServiceError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}

module.exports = ServiceError;
