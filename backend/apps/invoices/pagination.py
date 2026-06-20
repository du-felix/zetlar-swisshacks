from rest_framework.pagination import PageNumberPagination


class InvoicePagination(PageNumberPagination):
    """
    Bounded pagination for the invoice list.

    The whole point of the scale work: never ship the full table over the wire.
    Default 50 rows/page; clients can ask for up to 200 via ``?limit=``.
    Response envelope: {count, next, previous, results}.
    """

    page_size = 50
    page_size_query_param = "limit"
    max_page_size = 200
