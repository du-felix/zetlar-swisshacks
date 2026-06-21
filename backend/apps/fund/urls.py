from django.urls import path

from . import views

urlpatterns = [
    path("fund/", views.fund_status, name="fund-status"),
    path("fund/senior/deposit/", views.senior_deposit, name="fund-senior-deposit"),
    path("fund/senior/redeem/", views.senior_redeem, name="fund-senior-redeem"),
    path("fund/junior/deposit/", views.junior_deposit, name="fund-junior-deposit"),
    path("fund/engine/run/", views.engine_run, name="fund-engine-run"),
    path("fund/runs/", views.engine_runs, name="fund-engine-runs"),
]
