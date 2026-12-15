package com.clearway.claims.shared;

/** The request is valid, but not for the current state of the resource. */
public class ConflictException extends RuntimeException {
    public ConflictException(String message) {
        super(message);
    }
}
