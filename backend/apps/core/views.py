from django.conf import settings
from rest_framework.decorators import api_view
from rest_framework.response import Response


@api_view(["GET"])
def health(_request):
    """Liveness probe — confirms the API is up and which XRPL network it targets."""
    return Response(
        {
            "status": "ok",
            "service": "swisshacks-backend",
            "xrpl_network": settings.XRPL_NETWORK,
            "xrpl_json_rpc": settings.XRPL_JSON_RPC_URL,
        }
    )
