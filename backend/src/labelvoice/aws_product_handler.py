"""Product-only entry point; preserves shared persistent lookup safeguards."""

from labelvoice.aws_web_handler import handler as lookup, _json_response


def handler(event, context):
    if event.get("routeKey") != "GET /v1/products/{gtin}":
        return _json_response(404, {"code": "NOT_FOUND"})
    return lookup(event, context)
