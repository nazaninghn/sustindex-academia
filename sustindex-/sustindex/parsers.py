from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser


class JSONObjectParser(JSONParser):
    """Every endpoint reads named fields. A bare list, number or text has none and is the sender's mistake
    (400); without this the views failed on it with a 500."""

    def parse(self, stream, media_type=None, parser_context=None):
        data = super().parse(stream, media_type, parser_context)
        if not isinstance(data, dict):
            raise ParseError('Send a JSON object with named fields.')
        return data
