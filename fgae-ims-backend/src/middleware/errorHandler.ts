import type { ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { AppError } from "../utils/AppError.js";

const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // If the response has already started, pass the error onward.
  if (res.headersSent) {
    next(err);
    return;
  }

  // Handle application errors.
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
    });
    return;
  }

  // Handle request body size limit errors.
  if (err?.type === "entity.too.large") {
    res.status(413).json({
      status: "error",
      message: "Request body exceeds the allowed size",
    });
    return;
  }

  // Handle known Prisma database errors.
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002":
        res.status(409).json({
          status: "fail",
          message: "A record with this value already exists.",
        });
        return;

      case "P2003":
      case "P2014":
        res.status(409).json({
          status: "fail",
          message:
            "This operation conflicts with an existing database relationship.",
        });
        return;

      case "P2025":
        res.status(404).json({
          status: "fail",
          message: "The requested record was not found.",
        });
        return;
    }
  }

  // Log unexpected errors for developers.
  console.error("Unexpected error:", err);

  // Never expose internal error details to clients.
  res.status(500).json({
    status: "error",
    message: "Internal server error",
  });
};

export default errorHandler;
