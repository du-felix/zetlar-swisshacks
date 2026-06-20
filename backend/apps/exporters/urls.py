from django.urls import path

from . import views

urlpatterns = [
    path("exporters/", views.exporter_list),
    path("exporters/signup/", views.signup),
    path("exporters/<int:pk>/", views.exporter_detail),
    path("exporters/<int:pk>/kyc/", views.run_kyc),
    path("exporters/<int:pk>/bank/", views.connect_bank),
]
