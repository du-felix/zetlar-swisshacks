from django.urls import path

from . import views

urlpatterns = [
    path("status/", views.agent_status),
    path("decisions/", views.DecisionListView.as_view()),
    path("tick/", views.agent_tick),
    path("policy/", views.agent_policy),
]
