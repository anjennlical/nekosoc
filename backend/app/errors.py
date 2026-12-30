"""Erros em um formato único: {"detail": texto, "fields": {campo: texto}}."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class FieldError(Exception):
    def __init__(self, field: str, message: str):
        self.field = field
        self.message = message


def _translate(error: dict) -> str:
    kind, ctx = error["type"], error.get("ctx", {})
    if kind == "missing":
        return "Campo obrigatório."
    if kind == "string_too_short":
        return "Não pode ficar vazio."
    if kind == "string_too_long":
        return f"Texto longo demais (máximo de {ctx['max_length']} caracteres)."
    if kind == "enum":
        return "Opção inválida."
    if kind == "extra_forbidden":
        return "Campo desconhecido."
    if kind.startswith(("date", "time")):
        return "Data ou horário inválido."
    if kind == "json_invalid":
        return "JSON inválido."
    return "Valor inválido."


def _response(fields: dict[str, str]) -> JSONResponse:
    # O valor recebido fica fora da resposta de propósito: ele é dado não confiável.
    return JSONResponse(
        {"detail": "Alguns campos precisam de correção.", "fields": fields}, status_code=422
    )


def install(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    def on_validation(_request: Request, error: RequestValidationError):
        return _response(
            {
                ".".join(str(part) for part in item["loc"][1:]) or "body": _translate(item)
                for item in error.errors()
            }
        )

    @app.exception_handler(FieldError)
    def on_field(_request: Request, error: FieldError):
        return _response({error.field: error.message})
